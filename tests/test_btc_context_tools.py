import os
os.environ['ZGUA_LOCAL_ONLY'] = '1'
import unittest
from services.btc_context_tools import cvd, vwap, positioning, timeline


class ContextToolTests(unittest.TestCase):
    def rows(self, start=0, count=60):
        return {t * 60000: {'buyNotional': 300, 'sellNotional': 100, 'buyQty': 3, 'sellQty': 1}
                for t in range(start, start + count)}

    def test_cvd_resets_at_gap_and_midnight(self):
        rows = self.rows(count=60)
        result = cvd(rows, 900, 4000)
        self.assertEqual([p['value'] for p in result], [3000, 6000, 9000, 12000])
        del rows[17 * 60000]
        result = cvd(rows, 900, 4000)
        self.assertEqual([p['value'] for p in result], [3000, 3000, 6000])
        self.assertTrue(result[1]['breakBefore'])
        result = cvd(self.rows(start=1425, count=30), 900, 89000)
        self.assertEqual([p['value'] for p in result], [3000, 3000])
        self.assertTrue(result[1]['breakBefore'])

    def test_vwap_exact_quantity_and_anchor(self):
        rows = self.rows()
        rows[0]['buyNotional'] = 700
        session, anchored = vwap(rows, 900, 4000, 900)
        self.assertAlmostEqual(session[0]['value'], 6400 / 60)
        self.assertEqual(anchored[0]['value'], 100)
        self.assertEqual(len(anchored), 3)
        self.assertEqual(anchored[0]['time'], 1800)
        self.assertEqual(vwap(rows, 900, 4000, 20 * 60)[1][0]['time'], 1800)

    def test_vwap_session_reset_is_separate_from_continuous_anchor(self):
        rows = self.rows(count=1455)
        session, anchored = vwap(rows, 900, 90000, 0)
        self.assertTrue(session[-1]['breakBefore'])
        self.assertFalse(anchored[-1]['breakBefore'])

    def test_vwap_missing_start_or_gap_cannot_restart(self):
        rows = self.rows()
        del rows[0]
        self.assertEqual(vwap(rows, 900, 4000)[0], [])
        rows = self.rows()
        del rows[17 * 60000]
        self.assertEqual(len(vwap(rows, 900, 4000)[0]), 1)
        self.assertEqual(vwap(rows, 900, 4000, 17 * 60)[1], [])
        self.assertEqual(len(vwap(rows, 900, 4000, 30 * 60)[1]), 2)
        rows = self.rows()
        rows[60000]['buyQty'] = float('nan')
        self.assertEqual(vwap(rows, 900, 4000)[0], [])

    def test_positioning_uses_close_end_not_candle_open(self):
        price = [{'time': 0, 'value': 100}, {'time': 3600, 'value': 110}, {'time': 10800, 'value': 95}]
        oi = [{'time': 3600, 'value': 1000}, {'time': 7200, 'value': 900}, {'time': 10800, 'value': 800}]
        result = positioning(price, oi, 3600)
        self.assertEqual(len(result), 1)
        self.assertAlmostEqual(result[0]['priceChange'], 10)
        self.assertAlmostEqual(result[0]['oiChange'], -10)
        self.assertEqual(result[0]['label'], 'Price up / OI contracting')

    def test_timeline_excludes_zero_liquidations_keeps_zero_funding(self):
        panels = [{'id': 'funding', 'stale': False, 'series': [{'data': [{'time': 20, 'value': 0}]}]},
                  {'id': 'liquidations', 'stale': True, 'interval': '1h', 'series': [
                      {'name': 'Longs liquidated', 'data': [{'time': 0, 'value': 0}, {'time': 30, 'value': -500, 'partial': True}]}]}]
        result = timeline(panels)
        self.assertEqual(len(result), 2)
        self.assertEqual(result[0]['value'], 500)
        self.assertTrue(result[0]['partial'])
        self.assertTrue(result[0]['stale'])


if __name__ == '__main__':
    unittest.main()
