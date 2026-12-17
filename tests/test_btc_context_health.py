import os
os.environ['ZGUA_LOCAL_ONLY'] = '1'
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from flask import Flask
from services import btc_context_health as health, btc_context


class HealthTests(unittest.TestCase):
    def setUp(self):
        health.CACHE = None

    def test_exact_identity_and_unknown_are_not_running(self):
        runtime = {'pid': 10, 'nodePath': 'C:/node.exe', 'startedAt': '2026-11-16T22:15:10.1250827Z'}
        ticks = health.windows_ticks(runtime['startedAt'])
        self.assertEqual(ticks % 10000000, 1250827)
        with patch.object(health, 'native_identity', return_value={'state': 'Observed', 'path': runtime['nodePath'], 'ticks': ticks}):
            self.assertEqual(health.identity(runtime), 'Verified')
            self.assertEqual(health.identity(dict(runtime, startedAt='2026-11-16T22:15:10.1250826Z')), 'Mismatch')
        for state in ('Absent', 'Unknown'):
            with patch.object(health, 'native_identity', return_value={'state': state}):
                self.assertEqual(health.identity(runtime), state)
        self.assertEqual(health.identity(None), 'Unknown')
        self.assertEqual(health.identity(dict(runtime, pid=True)), 'Unknown')
        with patch.object(health, 'native_identity', side_effect=OSError('query denied')):
            self.assertEqual(health.identity(runtime), 'Unknown')

    def test_process_and_freshness_are_independent(self):
        now = 1794906000
        item = next(w for w in health.WORKERS if w[0] == 'spot')
        runtime = {'pid': 10, 'endsAt': now+100}
        status = {'symbol': 'BTCUSDT', 'pid': 10, 'at': now-5, 'lastMessageAt': now-2, 'connected': True, 'bookReady': True}
        def read(file):
            return runtime if file.endswith('runtime.json') else status
        with patch.object(health, 'read_json', side_effect=read), patch.object(health, 'identity', return_value='Verified'):
            self.assertEqual(health.worker(item, now)['status'], 'Messages recent')
            status['at'] = now-1000
            row = health.worker(item, now)
            self.assertEqual(row['process'], 'Verified')
            self.assertEqual(row['status'], 'Stale')
            status.update(at=now-2, connected=False)
            self.assertEqual(health.worker(item, now)['status'], 'Reconnecting')
            status.update(connected=True, bookReady=False)
            self.assertEqual(health.worker(item, now)['status'], 'Book not ready')
            status.update(bookReady=True, pid=99)
            self.assertEqual(health.worker(item, now)['status'], 'Status identity differs')

    def test_local_only_gate_precedes_reads(self):
        app = Flask(__name__)
        app.register_blueprint(btc_context.blueprint)
        with patch.dict(os.environ, {'ZGUA_LOCAL_ONLY': '0'}), patch.object(health, 'build') as build:
            self.assertEqual(app.test_client().get('/api/market-data/btc-context/health').status_code, 404)
            with self.assertRaises(PermissionError):
                health.snapshot()
            build.assert_not_called()

    def test_metadata_tail_and_corrupt_json_stay_read_only(self):
        now = datetime(2026, 11, 17, 9, tzinfo=timezone.utc).timestamp()
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            folder = root/'reports/market-flow-spot'
            folder.mkdir(parents=True)
            file = folder/'availability-2026-11-17.jsonl'
            record = {'symbol': 'BTCUSDT', 'category': 'spot', 'minute': (now-120)*1000, 'availableAt': (now-40)*1000, 'recordHash': 'a'*64}
            file.write_text('[]\n'+json.dumps(record)+'\n{"unfinished":')
            before = file.read_bytes()
            with patch.object(health, 'ROOT', root):
                result = health.publication(now)
                self.assertEqual(result['state'], 'Publication recent')
                self.assertFalse(result['originalRecordVerified'])
                self.assertIsNone(health.read_json('reports/market-flow-spot/availability-2026-11-17.jsonl'))
                self.assertEqual(health.read_json('not-there.json'), None)
            self.assertEqual(file.read_bytes(), before)

    def test_development_only_coverage_and_schedule_no_outcomes(self):
        from services import btc_data_quality
        evidence = {'day': '2026-11-23', 'asOf': 100, 'counts': {'Absent': 5}, 'expectedMinutes': 5, 'gapGroups': 1, 'latestMinute': None, 'disagreements': [], 'warnings': []}
        now = datetime(2026, 12, 1, tzinfo=timezone.utc).timestamp()
        with patch.object(health, 'read_json', return_value=None), patch.object(btc_data_quality, 'snapshot', return_value=evidence) as snapshot, patch.object(health, 'publication', return_value={'state': 'Unknown'}):
            result = health.build(now)
        snapshot.assert_called_once_with()
        self.assertEqual(result['coverage']['day'], '2026-11-23')
        self.assertTrue(all(s['state'] == 'Locked' for s in result['schedule'] if 'validation' in s['name']))
        self.assertFalse(result['authorizationVerified'])
        self.assertEqual(result['workers'][0]['status'], 'Unknown')

    def test_completed_findings_require_result_receipt(self):
        session = '20261116T221508Z'
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            folder = root/'reports/research-campaigns/btc-operational-review-v1'/(session+'-fixture-completed')
            folder.mkdir(parents=True)
            result = {'symbol': 'BTCUSDT', 'paperOnly': True, 'localOnly': True, 'partial': False, 'originalSummary': {'sampleCount': 1440}, 'timingArtefacts': [], 'observerReadFailures': [], 'pollEndHealthWarnings': [], 'conclusion': 'No cause established'}
            raw = json.dumps(result).encode()
            (folder/'report.json').write_bytes(raw)
            proof = {'resultHash': 'wrong', 'inputHash': 'a'*64, 'manifestHash': 'b'*64, 'completionReceipt': {'inputHash': 'a'*64, 'manifestHash': 'b'*64}}
            (folder/'receipt.json').write_text(json.dumps(proof))
            with patch.object(health, 'ROOT', root):
                self.assertIn('unverified', health.audit_findings(session)['state'])
                proof['resultHash'] = hashlib.sha256(raw).hexdigest()
                (folder/'receipt.json').write_text(json.dumps(proof))
                self.assertEqual(health.audit_findings(session)['state'], 'Saved completed review')

    def test_cached_snapshot_does_not_repeat_work(self):
        with patch.object(health.time, 'time', return_value=100), patch.object(health, 'build', return_value={'asOf': 100}) as build:
            health.snapshot()
            health.snapshot()
            self.assertEqual(build.call_count, 1)

    def test_audit_findings_are_not_read_before_deadline(self):
        from services import btc_data_quality
        now = datetime(2026, 11, 17, tzinfo=timezone.utc).timestamp()
        runtime = {'session': '20261116T221508Z', 'endsAt': now+60}
        def read(file):
            if file.endswith('btc-operational-audit-runtime.json'):
                return runtime
            if file.endswith('/status.json') and 'btc-operational-audit-v1' in file:
                return {'phase': 'completed', 'samples': True, 'at': now}
            return None
        with patch.object(health, 'read_json', side_effect=read), patch.object(health, 'audit_findings') as findings, patch.object(health, 'publication', return_value={}), patch.object(btc_data_quality, 'snapshot', side_effect=ValueError('No development evidence')):
            result = health.build(now)
        findings.assert_not_called()
        self.assertEqual(result['audit']['findings']['state'], 'Final review pending')
        self.assertIsNone(result['audit']['samples'])


if __name__ == '__main__':
    unittest.main()
