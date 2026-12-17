import unittest
from unittest.mock import patch
from services import market_data as m


class HistoryTests(unittest.TestCase):
    def setUp(self):
        cache_patch=patch.object(m.local_market_cache,'enabled',return_value=False)
        cache_patch.start()
        self.addCleanup(cache_patch.stop)
    def test_candles_page_backward_without_repeated_timestamps(self):
        with patch.object(m,'bybit',side_effect=[[['3000']],[['2000']],[]]) as provider,patch.object(m.time,'sleep'):
            rows=m.candle_history({'limit':1,'interval':'D'})
        self.assertEqual(rows,[['3000'],['2000']])
        self.assertEqual(provider.call_args.args[1]['end'],1999)

    def test_open_interest_walks_backward_and_stops_on_overlap(self):
        pages=[[{'timestamp':'3000','openInterest':'1'},{'timestamp':'2000','openInterest':'2'}],
               [{'timestamp':'1000','openInterest':'3'}]]
        with patch.object(m,'bybit',side_effect=pages) as provider, patch.object(m.time,'sleep'):
            rows=m.bybit_history('open-interest',{'limit':2})
        self.assertEqual(len(rows),3)
        self.assertEqual(provider.call_args.args[1]['endTime'],1999)

    def test_backfill_is_not_repeated_on_refresh(self):
        with patch.object(m,'bybit',return_value=[{'timestamp':'3000'}]) as provider:
            m.bybit_history('open-interest',{'limit':1},False)
        self.assertEqual(provider.call_count,1)

    def test_deribit_continuation_is_used_as_next_end(self):
        pages=[{'result':{'data':[[1999900000000,1,2,1,40]],'continuation':1999800000000}},
               {'result':{'data':[[1999700000000,1,2,1,30]],'continuation':None}}]
        with patch.object(m,'read_cache',return_value=None),patch.object(m,'http_json',side_effect=pages) as provider,patch.object(m.time,'time',return_value=2000000000),patch.object(m.time,'sleep'):
            payload=m.fetch_metric('iv','BTCUSDT','1d')
        self.assertEqual(provider.call_args.args[1]['end_timestamp'],1999800000000)
        self.assertEqual([p['value'] for p in payload['series'][0]['data']],[30.0,40.0])

    def test_collector_merges_history_but_not_window_relative_cvd(self):
        old={'series':[{'name':'OI','unit':'BTC','data':[{'time':100,'value':1},{'time':200,'value':2}]}]}
        new={'series':[{'name':'OI','unit':'BTC','data':[{'time':200,'value':3}]}],'updated':1}
        with patch.object(m,'fetch_metric',return_value=new),patch.object(m,'read_cache',return_value=old),patch.object(m,'postgres_enabled',return_value=False):
            result=m.collect('oi','BTCUSDT','1h')
        self.assertEqual(result['series'][0]['data'],[{'time':100,'value':1.0},{'time':200,'value':3.0}])

    def test_points_preserves_ten_years_of_daily_data_with_bound(self):
        self.assertEqual(len(m.points((i,1) for i in range(1,5001))),4000)


if __name__=='__main__': unittest.main()
