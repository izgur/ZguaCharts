"""Isolated display-cache correctness and contention tests; no provider access."""
import json
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

os.environ['ZGUA_LOCAL_ONLY'] = '1'
from flask import Flask
from services import btc_context as context, btc_display_journal as journal


class DisplayCacheTests(unittest.TestCase):
    def setUp(self):
        context.CACHE.clear()
        journal.CACHE.clear()
        self.app = Flask(__name__)
        self.app.register_blueprint(context.blueprint)

    def get(self, frame='1h'):
        return self.app.test_client().get('/api/market-data/btc-context?interval=' + frame)

    def test_hit_passes_blocked_builder_and_duplicate_miss_builds_once(self):
        entered, release, hit_done = threading.Event(), threading.Event(), threading.Event()
        responses = []
        now = context.time.time()
        context.CACHE[('4h', None)] = {'asOf': now, 'frame': '4h'}

        def build(frame, at, anchor):
            entered.set()
            if not release.wait(3):
                raise ValueError('fixture timed out')
            return {'asOf': at, 'frame': frame}

        def hit():
            responses.append(self.get('4h'))
            hit_done.set()

        workers = []
        with patch.object(context, 'build', side_effect=build) as builder:
            try:
                first = threading.Thread(target=lambda: responses.append(self.get()))
                workers.append(first)
                first.start()
                self.assertTrue(entered.wait(2))
                duplicate = threading.Thread(target=lambda: responses.append(self.get()))
                cached = threading.Thread(target=hit)
                workers.extend([duplicate, cached])
                duplicate.start()
                cached.start()
                self.assertTrue(hit_done.wait(1), 'Cached request blocked behind another build')
            finally:
                release.set()
                for worker in workers:
                    worker.join(4)
            self.assertTrue(all(not worker.is_alive() for worker in workers))
            self.assertEqual(builder.call_count, 1)
        self.assertEqual(len(responses), 3)
        self.assertTrue(all(response.status_code == 200 for response in responses))

    def test_busy_is_bounded_and_build_exception_releases_lock(self):
        context.BUILD_LOCK.acquire()
        try:
            with patch.object(context, 'BUILD_WAIT_SECONDS', 0.01):
                response = self.get()
                self.assertEqual(response.status_code, 503)
                self.assertEqual(response.headers['Retry-After'], '1')
        finally:
            context.BUILD_LOCK.release()
        with patch.object(context, 'build', side_effect=ValueError('fixture')):
            self.assertEqual(self.get().status_code, 503)
        self.assertTrue(context.BUILD_LOCK.acquire(blocking=False))
        context.BUILD_LOCK.release()

    def test_journal_invalidation_caps_duplicates_and_partial_tail(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / 'journal.jsonl'
            row = json.dumps({'symbol': 'BTCUSDT', 'value': 1}).encode()
            file.write_bytes(row + b'\n' + row + b'\ninvalid\n{"tail":')
            rows, warnings = journal.read(file)
            self.assertEqual(len(rows), 2)
            self.assertEqual(rows[0][1], row)
            self.assertEqual(warnings, ['Malformed journal row omitted'])
            self.assertIs(journal.read(file)[0], rows)
            self.assertEqual(journal.read(file, cap=1)[0], [])
            # A same-size replacement with identical mtime must not reuse old rows.
            original = file.stat()
            replacement = Path(tmp) / 'replacement'
            replacement.write_bytes(file.read_bytes().replace(b'"value": 1', b'"value": 2'))
            os.utime(replacement, ns=(original.st_atime_ns, original.st_mtime_ns))
            replacement.replace(file)
            self.assertEqual(journal.read(file)[0][0][0]['value'], 2)
            file.write_bytes(row + b'\n')
            self.assertEqual(len(journal.read(file)[0]), 1)
            with file.open('ab') as stream:
                stream.write(row + b'\n')
            self.assertEqual(len(journal.read(file)[0]), 2)
            file.unlink()
            self.assertEqual(journal.read(file), ([], []))

    def test_journal_cache_is_bounded(self):
        with tempfile.TemporaryDirectory() as tmp:
            for index in range(12):
                file = Path(tmp) / str(index)
                file.write_bytes(b'{"symbol":"BTCUSDT"}\n')
                journal.read(file)
            self.assertEqual(len(journal.CACHE), 8)


if __name__ == '__main__':
    unittest.main()
