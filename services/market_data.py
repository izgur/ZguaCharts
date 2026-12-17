"""Isolated, bounded market-data reads. Production web requests never call providers."""
from collections import OrderedDict
from copy import deepcopy
import json
import math
import os
import re
import threading
import time

from flask import Blueprint, jsonify, redirect, render_template, request
import requests
from services.market_data_catalog import METRICS, CONTEXT_METRICS, catalog, chart_link
from services.storage import database, postgres_enabled, setting
from services import local_market_cache


def cache_uses_postgres():
    return not local_market_cache.enabled() and postgres_enabled()


def persist_cache(key,payload):
    if local_market_cache.enabled():
        local_market_cache.write(key,payload)
    elif postgres_enabled():
        with database() as db:
            db.execute('INSERT INTO market_data_cache(cache_key,payload,updated) VALUES (?,?,?) ON CONFLICT(cache_key) DO UPDATE SET payload=EXCLUDED.payload,updated=EXCLUDED.updated',
                       (key,json.dumps(payload,allow_nan=False),payload['updated']))

blueprint = Blueprint('market_data', __name__)
MEMORY = OrderedDict()
RECHECKED = OrderedDict()
LOCK = threading.Lock()
FETCH_SLOT = threading.BoundedSemaphore(1)
COINALYZE_LOCK = threading.Lock()
COINALYZE_LAST_REQUEST = 0
INTERVALS = {'1h':3600,'4h':14400,'1d':86400}
GLOBAL_METRICS = {'stablecoins','sentiment'} | CONTEXT_METRICS
TTL = {'stablecoins':21600,'sentiment':21600,'funding':300,'iv':300}
TTL.update(dict.fromkeys(CONTEXT_METRICS,900))
DEFAULT_QUOTE_SYMBOLS = ('BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT','XRPUSDT','DOGEUSDT',
                         'ADAUSDT','TRXUSDT','AVAXUSDT','LINKUSDT','SUIUSDT','LTCUSDT')


class ProviderUnavailable(ValueError):
    pass


def key_for(metric, symbol, interval):
    return ':'.join((metric, 'GLOBAL' if metric in GLOBAL_METRICS else symbol,
                     '1d' if metric in GLOBAL_METRICS else interval))


def http_json(url, params=None, headers=None):
    # All destinations are hardcoded by adapters; no user-provided URLs or redirects.
    if url.startswith('https://api.coinalyze.net/'):
        global COINALYZE_LAST_REQUEST
        with COINALYZE_LOCK:
            time.sleep(max(0, 1.6 - (time.monotonic()-COINALYZE_LAST_REQUEST)))
            COINALYZE_LAST_REQUEST = time.monotonic()
    try:
        with requests.get(url, params=params, headers=headers, timeout=(3,8),
                          allow_redirects=False, stream=True) as response:
            if response.status_code != 200:
                raise ProviderUnavailable('Provider request unavailable; retry through the collector later.')
            chunks, size = [], 0
            for chunk in response.iter_content(65536):
                size += len(chunk)
                if size > 4 * 1024 * 1024:
                    raise ProviderUnavailable('Provider response exceeds the safety limit.')
                chunks.append(chunk)
            return json.loads(b''.join(chunks))
    except ProviderUnavailable:
        raise
    except (requests.RequestException, ValueError, TypeError):
        raise ProviderUnavailable('Provider connection or response is unavailable.') from None


def bybit(path, params):
    body = http_json('https://api.bybit.com/v5/market/' + path, params)
    if body.get('retCode') != 0:
        raise ProviderUnavailable('Bybit market data is unavailable for this symbol.')
    return body['result']['list']


def points(rows):
    clean = {}
    for timestamp, value in rows:
        try:
            timestamp, value = int(timestamp), float(value)
            if timestamp > 100000000000: timestamp //= 1000
            if timestamp > 0 and math.isfinite(value): clean[timestamp] = value
        except (ValueError, TypeError, OverflowError):
            continue
    return [{'time':timestamp,'value':clean[timestamp]} for timestamp in sorted(clean)[-4000:]]


def candle_history(params, backfill=True):
    rows=bybit('kline',params)
    for _ in range(3 if backfill else 0):
        if not rows or len(rows)<params.get('limit',1000): break
        earliest=min(int(row[0]) for row in rows)
        older=bybit('kline',dict(params,end=earliest-1))
        older=[row for row in older if int(row[0])<earliest]
        if not older: break
        rows += older
        if len(older)<params.get('limit',1000): break
        time.sleep(.12)
    return rows


def bybit_history(path, params, backfill=True):
    rows, end = [], int(time.time()*1000)
    for _ in range(20 if backfill else 1):
        page=bybit(path,dict(params,endTime=end))
        page=[row for row in page if int(row['timestamp'])<=end]
        if not page: break
        rows.extend(page)
        earliest=min(int(row['timestamp']) for row in page)
        if len(rows)>=4000 or len(page)<params['limit']: break
        end=earliest-1
        time.sleep(.12)
    return rows


def funding_history(symbol, interval):
    cached = read_cache(key_for('funding', symbol, interval))
    end, previous_end = int(time.time()*1000), None
    cutoff = end - 1826*86400000
    values, fetched = {}, {}
    if cached and (cached.get('historyVersion') == 2 or cached.get('historyBackfilled')):
        values.update((p['time'], p['value']) for p in cached['series'][0]['data'])
    # Backfill once, in the separate collector; subsequent passes only merge the tail.
    for _ in range(40 if not values else 1):
        rows = bybit('funding/history', {'category':'linear','symbol':symbol,'limit':200,'endTime':end})
        if not rows: break
        for row in sorted(rows, key=lambda r: int(r['fundingRateTimestamp'])):
            stamp = int(row['fundingRateTimestamp'])//1000
            key = stamp//86400*86400 if interval == '1d' else stamp
            if key not in fetched or stamp >= fetched[key]:
                fetched[key] = stamp
                values[key] = float(row['fundingRate'])*100
        earliest = min(int(row['fundingRateTimestamp']) for row in rows)
        if earliest <= cutoff or len(rows) < 200 or earliest == previous_end: break
        previous_end, end = earliest, earliest-1
        time.sleep(.12)
    return points(values.items())


def fetch_metric(metric, symbol, interval):
    meta = next((row for row in METRICS if row[0] == metric), None)
    if meta is None: raise ValueError('Unknown metric.')
    asset = symbol.replace('USDT','')
    previous=read_cache(key_for(metric,symbol,interval))
    backfill=not previous or previous.get('historyVersion')!=2
    series, note = [], ''
    if metric in CONTEXT_METRICS:
        context=read_cache('context:coingecko')
        if not context or time.time()-context['updated']>900:
            token=setting('COINGECKO_DEMO_API_KEY')
            body=http_json('https://api.coingecko.com/api/v3/global',headers={'x-cg-demo-api-key':token} if token else {})['data']
            total=float(body['total_market_cap']['usd']);shares=body['market_cap_percentage']
            btc,eth,usdt=(float(shares[k]) for k in ('btc','eth','usdt'))
            if not all(math.isfinite(v) for v in (total,btc,eth,usdt)) or total<=0 or min(btc,eth,usdt)<0 or btc+eth+usdt>100.01:
                raise ProviderUnavailable('Invalid global market context.')
            context={'updated':time.time(),'timestamp':int(body['updated_at']),
                     'values':{'btcd':btc,'ethd':eth,'btcethd':btc+eth,'usdtd':usdt,'totalcap':total,
                               'exbtccap':total*(1-btc/100),'exbtcethcap':total*(1-(btc+eth)/100)}}
            remember('context:coingecko',context)
        previous=read_cache(key_for(metric,symbol,interval))
        values={p['time']:p['value'] for p in previous['series'][0]['data']} if previous else {}
        values[context['timestamp']//86400*86400]=context['values'][metric]
        series=[{'name':meta[1],'unit':meta[2],'data':points(values.items())}]
        note='CoinGecko global capitalization methodology; daily last observed values collected since integration began. No historical backfill and no TradingView-index equivalence. Stablecoins and wrapped assets remain in the market universe.'
    elif metric in ('price','oi','funding','longshort','spotperp','basis'):
        base = {'category':'linear','symbol':symbol}
        minutes = {'1h':'60','4h':'240','1d':'D'}[interval]
        if metric in ('price','spotperp','basis'):
            rows = candle_history(dict(base,interval=minutes,limit=1000),backfill)
            if metric == 'price': series = [{'name':asset+' price','unit':'USDT','data':points((row[0],row[4]) for row in rows)}]
            else:
                spot = candle_history(dict(base,category='spot',interval=minutes,limit=1000),backfill)
                if metric == 'basis':
                    spot_by_time = {row[0]:float(row[4]) for row in spot}
                    data = [(row[0],100*(float(row[4])/spot_by_time[row[0]]-1)) for row in rows if row[0] in spot_by_time and spot_by_time[row[0]]>0]
                    series = [{'name':'Perpetual / spot price basis','unit':'%','data':points(data)}]
                    note = 'Matching Bybit perpetual/spot closes; 100 * (perpetual / spot - 1). Not funding or annualized yield.'
                else:
                    spot_by_time = {row[0]:float(row[6]) for row in spot}
                    data = [(row[0],spot_by_time[row[0]]/float(row[6])) for row in rows if row[0] in spot_by_time and float(row[6])>0]
                    series = [{'name':'Spot / perpetual turnover','unit':'ratio','data':points(data)}]
                    note = 'Bybit spot USDT turnover divided by linear-perpetual USDT turnover; not exchange-wide volume.'
        elif metric == 'oi':
            rows = bybit_history('open-interest',dict(base,intervalTime=interval,limit=200),backfill)
            series = [{'name':'Open interest','unit':asset,'data':points((row['timestamp'],row['openInterest']) for row in rows)}]
            note = 'Bybit linear-contract open interest in base-asset units. Paginated provider history; up to 4,000 observations, subject to provider availability.'
        elif metric == 'funding':
            data = funding_history(symbol, interval)
            series = [{'name':'Funding','unit':'% per event','data':data}]
            note = 'Actual funding observations; event intervals vary by instrument. Missing intervals are not fabricated.'
            if interval == '1d': note += ' Daily view: last funding event per UTC day, with up to five years of paginated provider history.'
        else:
            rows = bybit_history('account-ratio',dict(base,period=interval,limit=500),backfill)
            series = [{'name':'Long / short accounts','unit':'ratio','data':points((row['timestamp'],float(row['buyRatio'])/float(row['sellRatio'])) for row in rows if float(row['sellRatio'])>0)}]
            note = 'Account-count ratio, not dollar exposure, position size or probability.'
    elif metric == 'stablecoins':
        rows = http_json('https://stablecoins.llama.fi/stablecoincharts/all')
        series = [{'name':'Stablecoin circulating value','unit':'USD','data':points((row['date'],sum(float(value) for value in (row.get('totalCirculatingUSD') or {}).values())) for row in rows)}]
        note = 'Global circulating USD value from DefiLlama; changes are not necessarily exchange deposits.'
    elif metric == 'sentiment':
        body = http_json('https://api.alternative.me/fng/',{'limit':4000})
        series = [{'name':'Fear & Greed','unit':'0-100','data':points((row['timestamp'],row['value']) for row in body['data'])}]
        note = 'Alternative.me market-wide daily index. Attribution required; not coin-specific sentiment.'
    elif metric == 'iv':
        end = int(time.time()*1000)
        start=end-(3650 if interval=='1d' else 666 if interval=='4h' else 167)*86400000
        if not backfill: start=end-7*86400000
        values=[]
        for _ in range(20):
            body = http_json('https://www.deribit.com/api/v2/public/get_volatility_index_data',
                             {'currency':asset,'start_timestamp':start,'end_timestamp':end,
                              'resolution':'3600' if interval in ('1h','4h') else '1D'})
            if body.get('error'): raise ProviderUnavailable('Deribit volatility data is unavailable.')
            values.extend(body['result']['data'])
            continuation=body['result'].get('continuation')
            if continuation is None or int(continuation)>=end or int(continuation)<=start: break
            end=int(continuation)
            time.sleep(.12)
        data = points((row[0],row[4]) for row in values) if interval!='4h' else sorted({int(row[0])//1000:float(row[4]) for row in values}.items())
        if interval=='4h': data=[{'time':stamp,'value':value} for stamp,value in data]
        if interval == '4h':
            # Deribit has no native four-hour resolution: keep the last hourly
            # close per UTC bucket, excluding buckets with missing hourly bars.
            buckets = {}
            for point in data:
                buckets.setdefault(point['time']//14400*14400, []).append(point)
            data = [{'time':stamp,'value':rows[-1]['value']} for stamp,rows in sorted(buckets.items())
                    if len(rows)==4 and rows[-1]['time']==stamp+10800]
        series = [{'name':asset+' volatility index','unit':'index points','data':data}]
        note = 'Deribit volatility index, not 25-delta options skew. History may be capped by the provider.'
        if interval == '4h': note += ' Four-hour closes aggregated from complete hourly UTC buckets.'
    elif metric in ('cvd','liquidations','buyshare'):
        token = setting('COINALYZE_API_KEY')
        if not token: raise ProviderUnavailable('A free Coinalyze API key is required in server settings.')
        headers = {'api_key':token}
        exchanges = http_json('https://api.coinalyze.net/v1/exchanges',headers=headers)
        exchange = next((row['code'] for row in exchanges if row['name'].lower()=='bybit'),None)
        markets = http_json('https://api.coinalyze.net/v1/future-markets',headers=headers)
        market = next((row for row in markets if row['exchange']==exchange and row['symbol_on_exchange']==symbol and row.get('is_perpetual')),None)
        if not market or metric in ('cvd','buyshare') and not market.get('has_buy_sell_data'):
            raise ProviderUnavailable('This Coinalyze market does not expose the requested metric.')
        endpoint = 'ohlcv-history' if metric in ('cvd','buyshare') else 'liquidation-history'
        params = {'symbols':market['symbol'],'interval':{'1h':'1hour','4h':'4hour','1d':'daily'}[interval],
                  'from':int(time.time())-(3650 if interval=='1d' else 90)*86400,'to':int(time.time())}
        if metric=='liquidations': params['convert_to_usd']='true'
        body = http_json('https://api.coinalyze.net/v1/'+endpoint,params,headers)
        rows = sorted(body[0]['history'],key=lambda row:row['t']) if body else []
        if metric=='liquidations':
            series = [{'name':name,'unit':'USD','data':points((row['t'],row[field]) for row in rows)} for field,name in [('l','Long liquidations'),('s','Short liquidations')]]
        elif metric == 'buyshare':
            if any('bv' not in row or 'v' not in row for row in rows):
                raise ProviderUnavailable('Buy/sell volume is missing; buy-volume share is not estimated.')
            series = [{'name':'Buy-volume share','unit':'% of reported volume','data':points((row['t'],100*float(row['bv'])/float(row['v'])) for row in rows if float(row['v'])>0 and 0<=float(row['bv'])<=float(row['v']))}]
        else:
            cumulative, values = 0, []
            for row in rows:
                if 'bv' not in row: raise ProviderUnavailable('Buy/sell volume is missing; candle-colour CVD is not substituted.')
                cumulative += 2*float(row['bv'])-float(row['v'])
                values.append((row['t'],cumulative))
            series = [{'name':'CVD from reported buy/sell volume','unit':'provider volume units','data':points(values)}]
        note = 'Coinalyze / Bybit only. Intraday history is limited.' + (' CVD starts at zero at the first available observation.' if metric=='cvd' else '')
    else:
        raise ProviderUnavailable('This metric is currently available through external chart links only.')
    if not series or not any(row['data'] for row in series):
        raise ProviderUnavailable('No valid observations returned by the provider.')
    return {'metric':metric,'name':meta[1],'source':meta[3],'symbol':'GLOBAL' if metric in GLOBAL_METRICS else symbol,
            'interval':'1d' if metric in GLOBAL_METRICS else interval,'updated':time.time(),
            'note':note,'series':series,'historyBackfilled':metric=='funding' and interval=='1d','historyVersion':2,
            'attributionUrl':next(row['chartUrl'] for row in catalog()['sources'] if row['id']==meta[3])}


def read_cache(key):
    with LOCK:
        if key in MEMORY:
            MEMORY.move_to_end(key)
            return deepcopy(MEMORY[key])
    if local_market_cache.enabled():
        payload=local_market_cache.read(key)
        if payload:
            remember(key,payload)
            return payload
    elif postgres_enabled():
        with database() as db:
            row = db.execute('SELECT payload FROM market_data_cache WHERE cache_key=?',(key,)).fetchone()
        if row:
            payload=json.loads(row['payload'])
            remember(key,payload)
            return payload
    return None


def remember(key, payload):
    with LOCK:
        MEMORY[key]=deepcopy(payload)
        MEMORY.move_to_end(key)
        while len(MEMORY)>32: MEMORY.popitem(last=False)


def refresh_shared_cache(key, payload):
    if not payload: return read_cache(key)
    with LOCK:
        if time.monotonic()-RECHECKED.get(key,0)<10: return payload
        RECHECKED[key]=time.monotonic()
        RECHECKED.move_to_end(key)
        while len(RECHECKED)>64: RECHECKED.popitem(last=False)
    if local_market_cache.enabled():
        fresh=local_market_cache.read(key)
        if fresh:
            remember(key,fresh)
            return fresh
        return payload
    if cache_uses_postgres():
        # Check a tiny version value before downloading an unchanged history again.
        with database() as db:
            row=db.execute('SELECT updated FROM market_data_cache WHERE cache_key=?',(key,)).fetchone()
        if row and float(row['updated'])>float(payload['updated']):
            with LOCK: MEMORY.pop(key,None)
            return read_cache(key) or payload
    return payload


def collect(metric, symbol, interval):
    payload=fetch_metric(metric,symbol,interval)
    previous=read_cache(key_for(metric,symbol,interval))
    if previous and metric!='cvd':
        # Refresh the tail without shrinking already collected compatible history.
        for row in payload['series']:
            old=next((s for s in previous['series'] if s.get('name')==row.get('name') and s.get('unit')==row.get('unit')),None)
            if old: row['data']=points((p['time'],p['value']) for p in old['data']+row['data'])
    encoded=json.dumps(payload,allow_nan=False)
    if len(encoded.encode())>2000000: raise ProviderUnavailable('Dataset exceeds cache size limit.')
    key=key_for(metric,symbol,interval)
    persist_cache(key,payload)
    remember(key,payload)
    return payload


def collect_quotes():
    """One public batch snapshot, shared by every dashboard rather than per-symbol calls."""
    quotes = []
    fields = {'last':'lastPrice','change24h':'price24hPcnt','high24h':'highPrice24h',
              'low24h':'lowPrice24h','turnover24h':'turnover24h','volume24h':'volume24h',
              'fundingRate':'fundingRate','openInterest':'openInterest'}
    for row in bybit('tickers', {'category':'linear'})[:1500]:
        symbol = row.get('symbol','')
        if not re.fullmatch(r'[A-Z0-9]{2,24}USDT', symbol) or row.get('deliveryTime') not in (None,'','0',0):
            continue
        quote = {'symbol':symbol}
        for target, source in fields.items():
            try: value = float(row.get(source,''))
            except (ValueError,TypeError): value = None
            quote[target] = value if value is not None and math.isfinite(value) else None
        if quote['last'] is None or quote['last'] <= 0: continue
        if quote['change24h'] is not None: quote['change24h'] *= 100
        if quote['fundingRate'] is not None: quote['fundingRate'] *= 100
        quotes.append(quote)
    if not quotes: raise ProviderUnavailable('No valid public ticker quotes returned.')
    payload = {'source':'bybit','category':'linear','updated':time.time(),'quotes':quotes}
    persist_cache('quotes:bybit',payload)
    remember('quotes:bybit',payload)
    return payload


def collect_market_leaders(max_rank=200):
    if max_rank not in (200,1250): raise ValueError('Unsupported market universe.')
    headers = {}
    token = setting('COINGECKO_DEMO_API_KEY')
    if token: headers['x-cg-demo-api-key'] = token
    rows = []
    for page in range(1,2 if max_rank==200 else 6):
        batch = http_json('https://api.coingecko.com/api/v3/coins/markets',
                         {'vs_currency':'usd','order':'market_cap_desc','per_page':200 if max_rank==200 else 250,'page':page,
                          'sparkline':'false','price_change_percentage':'1h,24h,7d,14d,30d,200d,1y'}, headers)
        if not isinstance(batch,list): raise ProviderUnavailable('Market rankings unavailable.')
        rows.extend(batch)
        if max_rank>200 and page<5: time.sleep(2)
    coins = []
    for row in rows[:max_rank]:
        try:
            rank = int(row['market_cap_rank'])
            price, change = float(row['current_price']), float(row['price_change_percentage_24h'])
            cap = float(row['market_cap'])
        except (KeyError, TypeError, ValueError): continue
        if not 1 <= rank <= max_rank or price <= 0 or not all(map(math.isfinite, (price,change,cap))): continue
        identity = str(row.get('id',''))
        if not re.fullmatch(r'[a-z0-9-]{1,100}', identity): continue
        performance = {'1d':change}
        for period, field in (('1h','1h'),('1w','7d'),('2w','14d'),('1M','30d'),('200d','200d'),('1y','1y')):
            try: value = float(row.get('price_change_percentage_'+field+'_in_currency'))
            except (TypeError, ValueError): continue
            if math.isfinite(value): performance[period] = value
        image = str(row.get('image',''))
        if not image.startswith('https://coin-images.coingecko.com/'): image = ''
        coins.append({'id':identity,'symbol':str(row.get('symbol',''))[:16].upper(),
                      'name':str(row.get('name',''))[:100],'rank':rank,'last':price,
                      'change24h':change,'performance':performance,'image':image,'marketCap':cap,
                      'url':'https://www.coingecko.com/en/coins/'+identity})
        for field,key in (('circulating_supply','circulatingSupply'),('total_supply','totalSupply'),('max_supply','maxSupply'),('total_volume','volume24h'),('fully_diluted_valuation','fdv'),('high_24h','high24h'),('low_24h','low24h'),('ath','ath'),('atl','atl')):
            try: value=float(row.get(field))
            except (ValueError,TypeError): value=None
            coins[-1][key]=value if value is not None and math.isfinite(value) and value>=0 else None
        for field,key in (('price_change_24h','priceChange24h'),('market_cap_change_24h','capChange24h'),('market_cap_change_percentage_24h','capChangePct24h'),('ath_change_percentage','athChangePct'),('atl_change_percentage','atlChangePct')):
            from services.coin_details import finite
            coins[-1][key]=finite(row.get(field))
        for field,key in (('ath_date','athDate'),('atl_date','atlDate'),('last_updated','providerUpdated')):coins[-1][key]=str(row.get(field) or '')[:40]
    if not coins: raise ProviderUnavailable('No valid ranked markets returned.')
    payload = {'source':'CoinGecko','updated':time.time(),'coins':sorted(coins,key=lambda r:r['rank'])}
    persist_cache('markets:top'+str(max_rank),payload)
    remember('markets:top'+str(max_rank),payload)
    return payload


@blueprint.get('/api/market-data/leaders')
def market_leaders():
    extended = request.args.get('universe') == '1250'
    key = 'markets:top1250' if extended else 'markets:top200'
    payload = read_cache(key)
    if payload and (cache_uses_postgres() or local_market_cache.enabled()) and time.time()-payload['updated']>900:
        payload = refresh_shared_cache(key,payload)
    if not payload:
        if extended:
            payload = read_cache('markets:top200')
    if not payload:
        return jsonify(error='Top-200 snapshot not collected yet. CoinGecko may require a free Demo API key; configure COINGECKO_DEMO_API_KEY on the server.'),503
    result = deepcopy(payload)
    result['requestedUniverse'] = 1250 if extended else 200
    result['stale'] = time.time()-result['updated']>3600
    response = jsonify(result)
    response.headers['Cache-Control'] = 'no-store'
    return response


@blueprint.get('/api/market-data/coin/<identity>')
def coin_metadata(identity):
    if not re.fullmatch(r'[a-z0-9-]{1,100}',identity):return jsonify(error='Invalid coin ID'),400
    snapshots=[read_cache('markets:top1250'),read_cache('markets:top200')]
    coin=next((coin for snapshot in snapshots if snapshot for coin in snapshot.get('coins',[]) if coin['id']==identity and coin['rank']<=1000),None)
    if coin is None:return jsonify(error='Coin is not in the collected top 1000'),404
    from services.coin_details import queue_details
    detail=read_cache('coin-detail:'+identity)
    pending=queue_details(identity) if not detail or time.time()-detail['updated']>21600 else False
    return jsonify(coin=coin,detail=detail,pending=pending,stale=bool(detail and time.time()-detail['updated']>21600))


@blueprint.get('/community/market-data')
def page():
    return render_template('market-data.html')


@blueprint.get('/community/market-data/dashboard')
def dashboard():
    return redirect('/dashboard' + ('?' + request.query_string.decode('utf-8') if request.query_string else ''))


@blueprint.get('/community/market-data/dashboard2')
def personal_dashboard():
    return dashboard()


@blueprint.get('/community/market-data/dashboard3')
def experimental_dashboard():
    return dashboard()


@blueprint.get('/api/market-data/quotes')
def quote_data():
    raw = request.args.get('symbols',','.join(DEFAULT_QUOTE_SYMBOLS))
    symbols = list(dict.fromkeys(raw.split(',')))
    if not 1 <= len(symbols) <= 36 or any(not re.fullmatch(r'[A-Z0-9]{2,24}USDT',symbol) for symbol in symbols):
        return jsonify(error='Choose up to 36 USDT symbols.'),400
    payload = read_cache('quotes:bybit')
    if payload and (cache_uses_postgres() or local_market_cache.enabled()) and time.time()-payload['updated']>60:
        payload = refresh_shared_cache('quotes:bybit',payload)
    if setting('ZGUA_MARKET_DATA_FETCH_ON_REQUEST','0')=='1' and (not payload or time.time()-payload['updated']>60):
        if FETCH_SLOT.acquire(blocking=False):
            try: payload = collect_quotes()
            except (ProviderUnavailable,KeyError,TypeError,ValueError): pass
            finally: FETCH_SLOT.release()
    if not payload:
        return jsonify(error='No ticker snapshot collected yet. The market-data collector supplies these quotes.'),503
    quotes = {row['symbol']:row for row in payload['quotes']}
    response = jsonify(source=payload['source'],category='linear',updated=payload['updated'],
                       stale=time.time()-payload['updated']>900,
                       quotes=[quotes[symbol] for symbol in symbols if symbol in quotes],
                       missing=[symbol for symbol in symbols if symbol not in quotes])
    response.headers['Cache-Control']='no-store'
    return response


@blueprint.get('/api/market-data/catalog')
def source_catalog():
    return jsonify(catalog(bool(setting('COINALYZE_API_KEY'))))


@blueprint.get('/api/market-data/series')
def series_data():
    metric=request.args.get('metric','oi')
    symbol=request.args.get('symbol','BTCUSDT')
    interval=request.args.get('interval','4h')
    if metric not in {row[0] for row in METRICS} or symbol not in ('BTCUSDT','ETHUSDT') or interval not in INTERVALS:
        return jsonify(error='Choose a supported metric, BTC/ETH and 1h/4h/1d interval.'),400
    try:
        days=int(request.args.get('days','30'))
    except (ValueError,TypeError): return jsonify(error='Invalid period.'),400
    if days not in (0,7,30,90,180,365,730,1825): return jsonify(error='Choose a supported period or all collected history.'),400
    key=key_for(metric,symbol,interval)
    payload=read_cache(key)
    # PostgreSQL cache is authoritative between web and collector processes.
    if (cache_uses_postgres() or local_market_cache.enabled()) and payload and time.time()-payload['updated']>TTL.get(metric,120):
        payload=refresh_shared_cache(key,payload)
    can_fetch=setting('ZGUA_MARKET_DATA_FETCH_ON_REQUEST','0')=='1'
    if can_fetch and (not payload or time.time()-payload['updated']>TTL.get(metric,120)):
        if not FETCH_SLOT.acquire(blocking=False):
            if not payload: return jsonify(error='Market-data collector busy. Retry shortly.'),503,{'Retry-After':'5'}
        else:
            try: payload=collect(metric,symbol,interval)
            except (ProviderUnavailable,KeyError,TypeError,ValueError):
                if not payload: return jsonify(error='Provider unavailable; no dataset has been collected yet.'),503
            finally: FETCH_SLOT.release()
    if not payload:
        return jsonify(error='No collected dataset yet. Enable the separate collector; chart rendering is unaffected.'),503
    payload=deepcopy(payload)
    start=int(time.time())-days*86400 if days else 0
    for row in payload['series']: row['data']=[point for point in row['data'] if point['time']>=start]
    # A sequential five-minute collection cycle is not a real-time feed.
    # Allow a full cycle and retries before flagging otherwise useful snapshots.
    payload['stale']=time.time()-payload['updated']>(3600 if metric in CONTEXT_METRICS else 43200 if metric in GLOBAL_METRICS else 900)
    payload['requestedDays']=days
    payload['chartUrl']=chart_link(metric,symbol)
    all_times=[point['time'] for row in payload['series'] for point in row['data']]
    payload['coverage']={'from':min(all_times) if all_times else None,'to':max(all_times) if all_times else None,
                         'points':len(set(all_times)),'requestedFrom':start}
    payload['coverage']['limited'] = bool(start and (not all_times or min(all_times)>start+2*86400))
    payload['coverage']['message'] = ('Only available provider history is shown; the selected period is not fully covered.'
                                     if payload['coverage']['limited'] else '')
    response=jsonify(payload)
    response.headers['Cache-Control']='no-store'
    return response
