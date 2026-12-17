import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from services import btc_liquidations as liq


class LiquidationTests(unittest.TestCase):
    def test_observed_bars_zero_coverage_and_partial_intervals(self):
        now = 1794781800
        start = now // 900 * 900 - 1800
        common = {'symbol': 'BTCUSDT', 'source': 'bybit', 'market': 'linear', 'displayOnly': True}
        records = [dict(common, type='coverage', minute=t*1000, coveredSeconds=60, complete=True, at=(t+65)*1000)
                   for t in range(start, start+900, 60)]
        records += [dict(common, type='liquidation', eventTime=(start+100)*1000, receivedAt=(start+101)*1000,
                         quantityBTC=.5, bankruptcyPriceUSDT=80000, positionSide='long'),
                    dict(common, type='liquidation', eventTime=(start+1000)*1000, receivedAt=(start+1001)*1000,
                         quantityBTC=.25, bankruptcyPriceUSDT=80000, positionSide='short')]
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)/'reports/market-liquidations-display'
            folder.mkdir(parents=True)
            day = liq.datetime.fromtimestamp(now, liq.timezone.utc).strftime('%Y-%m-%d')
            journal = folder/(day+'.jsonl')
            journal.write_text('\n'.join(json.dumps(r) for r in records)+'\n')
            with patch.object(liq, 'ROOT', Path(temp)):
                panel = liq.panel(900, '15m', now)
            self.assertEqual(panel['series'][0]['data'][0]['value'], -40000)
            self.assertEqual(panel['series'][1]['data'][0]['value'], 0)
            self.assertFalse(panel['series'][0]['data'][0]['partial'])
            self.assertEqual(panel['series'][1]['data'][1]['value'], 20000)
            self.assertTrue(panel['series'][1]['data'][1]['partial'])
            # Conflicting coverage is not silently treated as complete.
            with journal.open('a') as stream:
                stream.write(json.dumps(records[0])+'\n')
            with patch.object(liq, 'ROOT', Path(temp)):
                self.assertTrue(liq.panel(900, '15m', now)['series'][0]['data'][0]['partial'])

    def test_no_history_is_not_zero(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(liq, 'ROOT', Path(temp)):
            panel = liq.panel(3600, '1h', 1794781800)
        self.assertTrue(panel['stale'])
        self.assertTrue(all(not s['data'] for s in panel['series']))


if __name__ == '__main__':
    unittest.main()
