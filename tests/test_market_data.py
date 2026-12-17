import json
import time
import unittest
from unittest.mock import patch
from app import app
from services import market_data as market
from services.market_data_catalog import catalog


class MarketDataTests(unittest.TestCase):
    def setUp(self):
        cache_patch=patch.object(market.local_market_cache,'enabled',return_value=False)
        cache_patch.start()
        self.addCleanup(cache_patch.stop)
        storage_patch=patch.object(market,'postgres_enabled',return_value=False)
        storage_patch.start()
        self.addCleanup(storage_patch.stop)
        self.old=dict(app.config)
        app.config.update(TESTING=True,DATABASE_URL='',ZGUA_MARKET_DATA_FETCH_ON_REQUEST='0')
        self.client=app.test_client()
        with market.LOCK: market.MEMORY.clear()

    def tearDown(self):
        app.config.clear();app.config.update(self.old)
        with market.LOCK: market.MEMORY.clear()

    def test_directory_is_isolated_and_makes_no_provider_requests(self):
        with patch.object(market,'http_json') as provider:
            response=self.client.get('/community/market-data')
            self.assertEqual(response.status_code,200)
            self.assertNotIn(b'/static/app.js',response.data)
            body=self.client.get('/api/market-data/catalog').get_json()
            self.assertGreaterEqual(len(body['sources']),55)
            provider.assert_not_called()
        self.assertFalse(next(row for row in body['metrics'] if row['id']=='netflows')['available'])

    def test_old_dashboard_and_home_redirect_to_personal_dashboard(self):
        with patch.object(market,'http_json') as provider:
            for path in ('/', '/community/market-data/dashboard','/community/market-data/dashboard2','/community/market-data/dashboard3'):
                response=self.client.get(path)
                self.assertEqual(response.status_code,302)
                self.assertEqual(response.headers['Location'],'/dashboard')
                page=self.client.get(path,follow_redirects=True)
                self.assertIn(b'workspace-logo',page.data)
                self.assertNotIn(b'/static/app.js',page.data)
            provider.assert_not_called()
        page=self.client.get('/dashboard')
        self.assertEqual(page.status_code,200)
        self.assertIn(b'<title>Dashboard |',page.data)
        self.assertNotIn(b'>Dashboard 3</a>',page.data)
        self.assertNotIn(b'>Dashboard</a>',page.data)
        self.assertEqual(page.data.count(b'class="personal-dashboard-link"'),1)
        self.assertIn(b"Igor's Dashboard",page.data)
        self.assertEqual(self.client.get('/community/market-data/dashboard3?bubbles=1').headers['Location'],'/dashboard?bubbles=1')

    def test_personal_dashboard_is_isolated_and_quotes_do_not_fetch_on_web(self):
        with patch.object(market,'http_json') as provider:
            response=self.client.get('/dashboard')
            self.assertEqual(response.status_code,200)
            self.assertNotIn(b'/static/app.js',response.data)
            self.assertIn(b'workspace-logo',response.data)
            self.assertEqual(self.client.get('/api/market-data/quotes').status_code,503)
            provider.assert_not_called()

    def test_dashboard_is_public_in_hosted_mode_but_strategy_workspace_is_not(self):
        with patch('app.hosted_mode',return_value=True):
            self.assertEqual(self.client.get('/dashboard').status_code,200)
            self.assertEqual(self.client.get('/strategy-dashboard').status_code,403)

    def test_quote_snapshot_filter_validation_and_retention(self):
        now=time.time()
        market.remember('quotes:bybit',{'source':'bybit','updated':now-1000,'quotes':[{'symbol':'BTCUSDT','last':12},{'symbol':'ETHUSDT','last':3}]})
        body=self.client.get('/api/market-data/quotes?symbols=ETHUSDT,SOLUSDT').get_json()
        self.assertTrue(body['stale'])
        self.assertEqual(body['quotes'],[{'symbol':'ETHUSDT','last':3}])
        self.assertEqual(body['missing'],['SOLUSDT'])
        self.assertEqual(len(market.read_cache('quotes:bybit')['quotes']),2)
        for symbols in ('https://evil.example','btc','',','.join('COIN'+str(i)+'USDT' for i in range(37))):
            self.assertEqual(self.client.get('/api/market-data/quotes',query_string={'symbols':symbols}).status_code,400)
        app.config['ZGUA_MARKET_DATA_FETCH_ON_REQUEST']='1'
        with patch.object(market,'collect_quotes',side_effect=market.ProviderUnavailable()):
            self.assertEqual(self.client.get('/api/market-data/quotes').status_code,200)

    def test_batch_quotes_numeric_safety_and_percentage_units(self):
        rows=[{'symbol':'BTCUSDT','lastPrice':'10','price24hPcnt':'.03','fundingRate':'-.0001','turnover24h':'NaN'},
              {'symbol':'BADUSDT','lastPrice':'Infinity'}, {'symbol':'BTCEUR','lastPrice':'5'},
              {'symbol':'EXPIRYUSDT','lastPrice':'5','deliveryTime':'1800000000000'}]
        with patch.object(market,'bybit',return_value=rows) as provider:
            payload=market.collect_quotes()
        self.assertEqual(provider.call_args.args,('tickers',{'category':'linear'}))
        self.assertEqual(len(payload['quotes']),1)
        quote=payload['quotes'][0]
        self.assertEqual(quote['change24h'],3)
        self.assertEqual(quote['fundingRate'],-.01)
        self.assertIsNone(quote['turnover24h'])

    def test_keys_and_provider_urls_are_not_exposed(self):
        with patch.object(market,'setting',return_value='secret-test-key'):
            body=self.client.get('/api/market-data/catalog').get_json()
        self.assertNotIn('secret-test-key',json.dumps(body))
        self.assertTrue(next(row for row in body['metrics'] if row['id']=='cvd')['available'])
        self.assertEqual(self.client.get('/api/market-data/series?metric=https://example.com').status_code,400)
        self.assertEqual(self.client.get('/api/market-data/series?symbol=anything').status_code,400)
        self.assertEqual(self.client.get('/api/market-data/series?days=100000').status_code,400)

    def test_read_only_web_never_contacts_provider(self):
        with patch.object(market,'http_json') as provider:
            self.assertEqual(self.client.get('/api/market-data/series').status_code,503)
            provider.assert_not_called()

    def test_cache_is_bounded_and_history_is_filtered_without_mutating_snapshot(self):
        now=int(time.time())
        payload={'metric':'oi','updated':now-1000,'series':[{'name':'OI','unit':'BTC','data':[{'time':now-10*86400,'value':1},{'time':now,'value':2}]}]}
        market.remember('oi:BTCUSDT:4h',payload)
        response=self.client.get('/api/market-data/series?metric=oi&days=7').get_json()
        self.assertTrue(response['stale']);self.assertEqual(response['coverage']['points'],1)
        self.assertEqual(len(market.read_cache('oi:BTCUSDT:4h')['series'][0]['data']),2)
        for index in range(50): market.remember(str(index),payload)
        self.assertEqual(len(market.MEMORY),32)

    def test_point_safety_and_sorting(self):
        self.assertEqual(market.points([(1700000001000,'2'),(1700000000,1),(1700000000,3),(1700000002,float('nan'))]),
                         [{'time':1700000000,'value':3.0},{'time':1700000001,'value':2.0}])

    def test_daily_funding_paginates_and_keeps_last_event_of_day(self):
        stamp=1800000000000
        first=[{'fundingRateTimestamp':str(stamp-i*8*3600000),'fundingRate':'.0001'} for i in range(200)]
        older=[{'fundingRateTimestamp':str(stamp-200*8*3600000),'fundingRate':'.0009'}]
        with patch.object(market,'bybit',side_effect=[first,older]) as provider, patch.object(market.time,'sleep'):
            body=market.fetch_metric('funding','BTCUSDT','1d')
        self.assertEqual(provider.call_count,2)
        self.assertEqual(provider.call_args.args[1]['endTime'],int(first[-1]['fundingRateTimestamp'])-1)
        self.assertTrue(body['historyBackfilled'])
        self.assertIn('last funding event',body['note'])
        newest_day=stamp//86400000*86400
        self.assertEqual(next(p['value'] for p in body['series'][0]['data'] if p['time']==newest_day),.01)
        # Daily history already backfilled: only request the latest page and retain the old tail.
        market.remember('funding:BTCUSDT:1d',body)
        with patch.object(market,'bybit',return_value=first) as provider:
            updated=market.fetch_metric('funding','BTCUSDT','1d')
        self.assertEqual(provider.call_count,1)
        self.assertEqual(updated['series'],body['series'])

    def test_market_rankings_are_cached_bounded_and_read_only(self):
        rows=[{'id':'bitcoin','symbol':'btc','name':'Bitcoin','current_price':100,
               'price_change_percentage_24h':3,'price_change_percentage_1h_in_currency':.5,
               'price_change_percentage_30d_in_currency':None,'market_cap':1000000,'market_cap_rank':1},
              {'id':'bad','market_cap_rank':2,'current_price':float('inf'),
               'price_change_percentage_24h':3,'market_cap':10}]
        with patch.object(market,'http_json',return_value=rows):
            body=market.collect_market_leaders()
        self.assertEqual(len(body['coins']),1)
        self.assertEqual(body['coins'][0]['symbol'],'BTC')
        self.assertEqual(body['coins'][0]['performance'],{'1d':3,'1h':.5})
        with patch.object(market,'http_json') as provider:
            response=self.client.get('/api/market-data/leaders')
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.get_json()['source'],'CoinGecko')
            provider.assert_not_called()

    def test_dashboard3_and_extended_rankings_are_isolated(self):
        with patch.object(market,'http_json') as provider:
            page=self.client.get('/dashboard')
            self.assertEqual(page.status_code,200)
            self.assertIn(b'market-workspace3.js',page.data)
            self.assertNotIn(b'/static/app.js',page.data)
            provider.assert_not_called()
        def page(url,params,headers):
            rank=(params['page']-1)*250+1
            return [{'id':'coin-'+str(rank),'symbol':'c'+str(rank),'name':'Coin',
                     'current_price':1,'market_cap_rank':rank,'market_cap':100,
                     'price_change_percentage_24h':2,'circulating_supply':123}]
        with patch.object(market,'http_json',side_effect=page) as provider,patch.object(market.time,'sleep'):
            snapshot=market.collect_market_leaders(1250)
        self.assertEqual(provider.call_count,5)
        self.assertEqual(snapshot['coins'][-1]['rank'],1001)
        self.assertEqual(snapshot['coins'][-1]['circulatingSupply'],123)
        with patch.object(market,'http_json') as provider:
            response=self.client.get('/api/market-data/leaders?universe=1250')
            self.assertEqual(response.get_json()['requestedUniverse'],1250)
            provider.assert_not_called()

    def test_partial_history_is_explicit(self):
        now=int(time.time())
        market.remember('funding:BTCUSDT:1d',{'metric':'funding','updated':now,'series':[{'data':[{'time':now-60*86400,'value':.01},{'time':now,'value':.005}]}]})
        body=self.client.get('/api/market-data/series?metric=funding&interval=1d&days=1825').get_json()
        self.assertTrue(body['coverage']['limited'])
        self.assertIn('not fully covered',body['coverage']['message'])

    def test_global_dominance_uses_one_snapshot_and_real_denominator(self):
        now=int(time.time())
        raw={'data':{'updated_at':now,'total_market_cap':{'usd':1000},'market_cap_percentage':{'btc':60,'eth':12,'usdt':5}}}
        with patch.object(market,'http_json',return_value=raw) as provider:
            combined=market.fetch_metric('btcethd','BTCUSDT','4h')
            exbtceth=market.fetch_metric('exbtcethcap','ETHUSDT','1d')
            btc=market.fetch_metric('btcd','BTCUSDT','1h')
        self.assertEqual(provider.call_count,1)
        self.assertEqual(combined['series'][0]['data'][0]['value'],72)
        self.assertAlmostEqual(exbtceth['series'][0]['data'][0]['value'],280)
        self.assertEqual(btc['series'][0]['data'][0]['value'],60)
        self.assertEqual(btc['symbol'],'GLOBAL')
        self.assertEqual(len(btc['series'][0]['data']),1)
        self.assertIn('No historical backfill',btc['note'])

    def test_long_periods_and_all_keep_real_coverage(self):
        now=int(time.time())
        market.remember('price:BTCUSDT:1d',{'metric':'price','updated':now,'series':[{'data':[{'time':now-400*86400,'value':1},{'time':now,'value':2}]}]})
        for days in (0,730,1825):
            body=self.client.get('/api/market-data/series?metric=price&interval=1d&days='+str(days)).get_json()
            self.assertEqual(body['coverage']['points'],2)
            self.assertEqual(body['chartUrl'],'https://www.bybit.com/trade/usdt/BTCUSDT')
        self.assertEqual(self.client.get('/api/market-data/series?metric=price&interval=1d&days=365').get_json()['coverage']['points'],1)

    def test_guides_cover_every_metric_and_daily_price_history_is_bounded(self):
        self.assertEqual(next(row for row in catalog()['metrics'] if row['id']=='iv')['chartUrl'],'https://www.deribit.com/statistics/BTC/volatility-index')
        for row in catalog()['metrics']:
            self.assertTrue(row['sourceName'])
            self.assertTrue(all(row['guide'].values()))
        rows=[['1700000000000','1','2','1','2','500','1000']]
        with patch.object(market,'bybit',side_effect=[rows.copy(),[]]) as provider:
            market.fetch_metric('price','BTCUSDT','1d')
            self.assertEqual(provider.call_count,1)

    def test_spot_perp_uses_matching_quote_turnover(self):
        perp=[['1700000000000','1','2','1','2','500','1000']]
        spot=[['1700000000000','1','2','1','2','50','100']]
        with patch.object(market,'bybit',side_effect=[perp,spot]):
            body=market.fetch_metric('spotperp','BTCUSDT','4h')
        self.assertEqual(body['series'][0]['data'][0]['value'],.1)

    def test_price_basis_matches_spot_timestamps_and_retains_sign(self):
        perp=[['1700000000000','1','2','1','101','500','1000'],['1700003600000','1','2','1','98','500','1000'],['1700007200000','1','2','1','99','500','1000']]
        spot=[['1700000000000','1','2','1','100','50','100'],['1700003600000','1','2','1','100','50','100']]
        with patch.object(market,'bybit',side_effect=[perp,spot]):
            body=market.fetch_metric('basis','BTCUSDT','4h')
        self.assertEqual(len(body['series'][0]['data']),2)
        self.assertAlmostEqual(body['series'][0]['data'][0]['value'],1)
        self.assertAlmostEqual(body['series'][0]['data'][1]['value'],-2)

    def test_api_key_metadata_and_reported_buy_volume_share(self):
        keyed=[row for row in catalog()['metrics'] if row['integration']=='api-key']
        self.assertEqual({row['id'] for row in keyed},{'cvd','liquidations','buyshare'})
        self.assertTrue(all(row['keyEnvironmentVariable']=='COINALYZE_API_KEY' for row in keyed))
        exchanges=[{'name':'Bybit','code':'X'}]
        markets=[{'exchange':'X','symbol_on_exchange':'BTCUSDT','symbol':'BTC_PERP.X','is_perpetual':True,'has_buy_sell_data':True}]
        history=[{'history':[{'t':1700000000,'v':10,'bv':7},{'t':1700003600,'v':0,'bv':0}]}]
        with patch.object(market,'setting',return_value='private'),patch.object(market,'http_json',side_effect=[exchanges,markets,history]) as api:
            body=market.fetch_metric('buyshare','BTCUSDT','4h')
        self.assertIn('/ohlcv-history',api.call_args.args[0])
        self.assertEqual(body['series'][0]['data'],[{'time':1700000000,'value':70.0}])

    def test_funding_is_event_data_and_ratio_is_accounts(self):
        with patch.object(market,'bybit',return_value=[{'fundingRateTimestamp':'1700000000000','fundingRate':'-.0001'}]):
            body=market.fetch_metric('funding','BTCUSDT','4h')
            self.assertEqual(body['series'][0]['data'][0]['value'],-.01)
        with patch.object(market,'bybit',return_value=[{'timestamp':'1700000000000','buyRatio':'.6','sellRatio':'.4'}]):
            self.assertAlmostEqual(market.fetch_metric('longshort','BTCUSDT','4h')['series'][0]['data'][0]['value'],1.5)

    def test_explicit_optional_key_requirement_and_no_fake_netflows(self):
        with patch.object(market,'setting',return_value=None):
            with self.assertRaises(market.ProviderUnavailable): market.fetch_metric('cvd','BTCUSDT','4h')
        with self.assertRaises(market.ProviderUnavailable): market.fetch_metric('netflows','BTCUSDT','4h')

    def test_cvd_uses_buy_sell_volume_and_refuses_missing_side_data(self):
        exchanges=[{'name':'Bybit','code':'X'}]
        markets=[{'exchange':'X','symbol_on_exchange':'BTCUSDT','symbol':'BTC_PERP.X','is_perpetual':True,'has_buy_sell_data':True}]
        history=[{'history':[{'t':1700000000,'v':10,'bv':7},{'t':1700003600,'v':8,'bv':2}]}]
        with patch.object(market,'setting',return_value='private'),patch.object(market,'http_json',side_effect=[exchanges,markets,history]):
            body=market.fetch_metric('cvd','BTCUSDT','1h')
        self.assertEqual([row['value'] for row in body['series'][0]['data']],[4,0])
        history[0]['history'][0].pop('bv')
        with patch.object(market,'setting',return_value='private'),patch.object(market,'http_json',side_effect=[exchanges,markets,history]):
            with self.assertRaises(market.ProviderUnavailable): market.fetch_metric('cvd','BTCUSDT','1h')

    def test_deribit_four_hour_closes_use_complete_hourly_buckets(self):
        start=1700006400//14400*14400
        rows=[[1000*(start+3600*i),0,0,0,10+i] for i in range(6)]
        with patch.object(market,'http_json',return_value={'result':{'data':rows}}) as provider:
            body=market.fetch_metric('iv','BTCUSDT','4h')
        self.assertEqual(provider.call_args.args[1]['resolution'],'3600')
        self.assertEqual(body['series'][0]['data'],[{'time':start,'value':13}])

    def test_broken_local_fetch_keeps_previous_snapshot(self):
        now=int(time.time())
        market.remember('oi:BTCUSDT:4h',{'updated':now-1000,'series':[{'data':[{'time':now,'value':1}]}]})
        app.config['ZGUA_MARKET_DATA_FETCH_ON_REQUEST']='1'
        with patch.object(market,'collect',side_effect=market.ProviderUnavailable()):
            response=self.client.get('/api/market-data/series')
        self.assertEqual(response.status_code,200);self.assertTrue(response.get_json()['stale'])


if __name__=='__main__':unittest.main()
