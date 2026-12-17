import os
os.environ['ZGUA_LOCAL_ONLY'] = '1'
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from services import btc_data_quality as quality, btc_display_journal as journal


class QualityTests(unittest.TestCase):
    def setUp(self):
        journal.CACHE.clear()
        quality.CACHE.clear()

    def test_mature_denominator_disjoint_states_and_unfinished_tail(self):
        start = int(datetime(2026, 11, 16, tzinfo=timezone.utc).timestamp())
        row = {'type': 'minute', 'source': 'bybit', 'category': 'spot', 'symbol': 'BTCUSDT',
               'minute': start*1000, 'partial': False, 'buyNotional': 300, 'sellNotional': 100}
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)/'reports/market-flow-spot'
            folder.mkdir(parents=True)
            records = [row, dict(row, minute=(start+60)*1000, partial=True),
                       dict(row, minute=(start+120)*1000), dict(row, minute=(start+120)*1000),
                       dict(row, minute=(start+180)*1000)]
            lines = [json.dumps(r, separators=(',', ':')) for r in records]
            (folder/'bybit-spot-2026-11-16.jsonl').write_text('\n'.join(lines)+'\n{"unfinished":')
            proof = {'symbol': 'BTCUSDT', 'category': 'spot', 'minute': start*1000,
                     'availableAt': (start+61)*1000, 'recordHash': hashlib.sha256(lines[0].encode()).hexdigest()}
            (folder/'availability-2026-11-16.jsonl').write_text(json.dumps(proof)+'\n')
            before = {f.name: f.read_bytes() for f in folder.iterdir()}
            with patch.object(quality, 'ROOT', Path(tmp)):
                result = quality.build('2026-11-16', start+375)
            self.assertEqual(result['expectedMinutes'], 5)
            self.assertEqual(result['counts'], {'Proven': 1, 'Partial': 1, 'Conflicting': 1, 'Unproven': 1, 'Absent': 1})
            self.assertEqual(result['publicationDelaySeconds']['p95'], 1)
            self.assertFalse(result['reservedHoldoutConsumed'])
            self.assertEqual(before, {f.name: f.read_bytes() for f in folder.iterdir()})

    def test_validation_future_and_traversal_rejected_before_read(self):
        now = datetime(2026, 11, 16, tzinfo=timezone.utc).timestamp()
        with patch.object(quality.time, 'time', return_value=now), patch.object(quality, 'build') as build:
            for day in ('2026-11-24', '2026-12-15', '2026-11-17', '../2026-11-15', '2026-11-02', '2026-1-1'):
                with self.assertRaises(ValueError):
                    quality.snapshot(day)
            build.assert_not_called()

    def test_cache_hits_and_invalidates_on_append(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp)/'feed.jsonl'
            file.write_text('{"symbol":"BTCUSDT","minute":1}\n')
            before = journal.stats()
            first, _ = journal.read(file)
            second, _ = journal.read(file)
            self.assertIs(first, second)
            self.assertEqual(journal.stats()['reads'], before['reads']+1)
            with file.open('a') as stream:
                stream.write('{"symbol":"BTCUSDT","minute":2}\n')
            third, _ = journal.read(file)
            self.assertEqual(len(third), 2)
            self.assertEqual(journal.stats()['reads'], before['reads']+2)

    def test_audit_tampering_and_missing_verifier_are_not_verified(self):
        minute = int(datetime(2026, 11, 15, tzinfo=timezone.utc).timestamp())*1000
        row = {'symbol': 'BTCUSDT', 'minute': minute, 'trades': 1, 'buyNotional': 10, 'sellNotional': 0}
        line = json.dumps(row).encode()
        h = quality.sha(line)
        audit = {'symbol': 'BTCUSDT', 'market': 'spot', 'paperOnly': True,
                 'observations': [{'primary': row, 'shadow': dict(row, trades=2), 'primaryRowHash': h, 'shadowRowHash': 'shadow'}]}
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)/'reports/research-campaigns'
            folder.mkdir(parents=True)
            file = folder/'collector-disagreement-audit-20261116.json'
            file.write_text(json.dumps(audit))
            Path(str(file)+'.receipt.json').write_text('{"hash":"expected"}')
            for hashes in (['wrong', h, 'shadow'], None):
                with patch.object(quality, 'ROOT', Path(tmp)), patch.object(quality, 'object_hashes', return_value=hashes):
                    results, _, _ = quality.audits('2026-11-15', {minute: [(row, line)]}, {minute: [{'recordHash': h}]})
                self.assertFalse(results[0]['auditReceiptVerified'])
                self.assertFalse(results[0]['shadowOriginalReRead'])
                self.assertTrue(results[0]['primaryRecordVerified'])

    def test_exact_javascript_float_serialization(self):
        expected = hashlib.sha256(b'{"value":0.000077}').hexdigest()
        hashes = quality.object_hashes([{'value': .000077}])
        if hashes is None:
            self.skipTest('Local Node verification unavailable')
        self.assertEqual(hashes, [expected])


if __name__ == '__main__':
    unittest.main()
