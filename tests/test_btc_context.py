import os
os.environ['ZGUA_LOCAL_ONLY'] = '1'
import unittest
import tempfile
import json
from pathlib import Path
from unittest.mock import patch
from flask import Flask
from services import btc_context as context


class ContextTests(unittest.TestCase):
    def test_embedded_context_allows_only_same_origin_framing(self):
        app = Flask(__name__, template_folder=str(context.ROOT / 'templates'))
        app.register_blueprint(context.blueprint)
        response = app.test_client().get('/btc-context?embed=1')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers['X-Frame-Options'], 'SAMEORIGIN')
        self.assertIn("frame-ancestors 'self'", response.headers['Content-Security-Policy'])
        self.assertIn(b'context-embedded', response.data)

    def test_journal_scope_duplicates_partial_and_bounded_tail(self):
        now = 1794434400
        minute = (now // 60 - 5) * 60000
        row = {'symbol': 'BTCUSDT', 'minute': minute, 'partial': False, 'buyNotional': 30, 'sellNotional': 10}
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / 'reports' / 'fixture'
            folder.mkdir(parents=True)
            date = context.datetime.fromtimestamp(now, context.timezone.utc).strftime('%Y-%m-%d')
            rows = [row, row, dict(row, minute=minute+60000, symbol='ETHUSDT'),
                    dict(row, minute=minute+120000, partial=True), dict(row, minute=minute-60000)]
            (folder / ('feed-' + date + '.jsonl')).write_text('\n'.join(json.dumps(r) for r in rows)+'\n{"incomplete":')
            with patch.object(context, 'ROOT', Path(tmp)):
                result, warnings = context.minute_rows('fixture', 'feed-', now)
            self.assertEqual(list(result), [minute-60000])
            self.assertFalse(warnings)

    def test_complete_flow_only_and_volume_weighted(self):
        rows = {i * 60000: {'buyNotional': 30, 'sellNotional': 10} for i in range(15)}
        result = context.aggregate(rows, 900, 2000)
        self.assertEqual(result, [{'time': 0, 'value': 50}])
        del rows[60000]
        self.assertEqual(context.aggregate(rows, 900, 2000), [])

    def test_route_scope_and_no_provider_fetch(self):
        app = Flask(__name__)
        app.register_blueprint(context.blueprint)
        context.CACHE.clear()
        with patch.object(context.local_market_cache, 'read', return_value=None), \
                patch.object(context, 'minute_rows', return_value=({}, [])), \
                patch.object(context, 'liquidation_panel', return_value={'id': 'liquidations', 'series': [{'data': []}]}), \
                patch('services.market_data.http_json') as network:
            response = app.test_client().get('/api/market-data/btc-context?interval=15m')
            self.assertEqual(response.status_code, 200)
            body = response.get_json()
            self.assertTrue(body['displayOnly'])
            self.assertTrue(all(not s['data'] for p in body['panels'] for s in p['series']))
            self.assertEqual(app.test_client().get('/api/market-data/btc-context?interval=1m').status_code, 400)
            for anchor in ('nope', '0', '123', str(int(context.time.time()) + 3600)):
                self.assertEqual(app.test_client().get('/api/market-data/btc-context?anchor='+anchor).status_code, 400)
            network.assert_not_called()

    def test_oi_change_does_not_bridge_missing_observations(self):
        now = 200000
        payload = {'updated': now, 'series': [{'data': [{'time': now - 14400, 'value': 100},
                                                      {'time': now - 10800, 'value': 110},
                                                      {'time': now - 3600, 'value': 120}]}]}
        with patch.object(context.local_market_cache, 'read', return_value=payload), \
                patch.object(context, 'minute_rows', return_value=({}, [])):
            data = context.build('1h', now)
            changes = next(p for p in data['panels'] if p['id'] == 'oi-change')['series'][0]['data']
            self.assertEqual(len(changes), 1)
            self.assertAlmostEqual(changes[0]['value'], 10)
            self.assertTrue(next(p for p in data['panels'] if p['id'] == 'pressure')['stale'])


if __name__ == '__main__':
    unittest.main()
