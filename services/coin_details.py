"""Bounded, cached coin metadata enrichment; provider I/O runs off the request thread."""
from collections import OrderedDict
from contextlib import nullcontext
from html.parser import HTMLParser
import ipaddress
import math
import threading
import time
from urllib.parse import urlsplit
from flask import current_app,has_app_context

PENDING=OrderedDict()
LOCK=threading.Lock()
WORKER=None
LAST_FETCH=0
RETRY={}
IN_FLIGHT=set()


def safe_url(value):
    if not isinstance(value,str) or len(value)>1500:return ''
    try:
        url=urlsplit(value.strip())
        if url.scheme not in ('https','http') or not url.hostname or url.username or url.password:return ''
        host=url.hostname.lower()
        if '.' not in host or host.endswith(('.local','.localhost','.internal')):return ''
        try:
            if not ipaddress.ip_address(host).is_global:return ''
        except ValueError:pass
        return url.geturl()
    except ValueError:return ''


def finite(value):
    try:
        number=float(value)
        return number if math.isfinite(number) else None
    except (TypeError,ValueError):return None


class PlainText(HTMLParser):
    def __init__(self):super().__init__();self.parts=[]
    def handle_data(self,data):self.parts.append(data)


def clean_details(body,identity):
    if body.get('id')!=identity:raise ValueError('Coin identity mismatch')
    links=body.get('links') or {};market=body.get('market_data') or {}
    text=PlainText();text.feed(str((body.get('description') or {}).get('en',''))[:20000])
    urls=lambda values:[url for value in (values or []) if (url:=safe_url(value))][:8]
    tickers=[]
    for row in (body.get('tickers') or [])[:100]:
        if row.get('coin_id')!=identity or row.get('is_anomaly') or row.get('is_stale'):continue
        exchange=row.get('market') or {}
        tickers.append({'exchange':str(exchange.get('name',''))[:80],'exchangeId':str(exchange.get('identifier',''))[:80],
                        'base':str(row.get('base','')).upper()[:100],'quote':str(row.get('target','')).upper()[:40],
                        'url':safe_url(row.get('trade_url')),'trust':str(row.get('trust_score',''))[:20],
                        'volumeUsd':finite((row.get('converted_volume') or {}).get('usd'))})
    metrics={}
    for key in ('current_price','market_cap','fully_diluted_valuation','total_volume','high_24h','low_24h','ath','ath_change_percentage','atl','atl_change_percentage'):
        metrics[key]=finite((market.get(key) or {}).get('usd'))
    for key in ('price_change_percentage_24h','price_change_percentage_7d','price_change_percentage_14d','price_change_percentage_30d','price_change_percentage_60d','price_change_percentage_200d','price_change_percentage_1y','market_cap_change_percentage_24h','circulating_supply','total_supply','max_supply'):
        metrics[key]=finite(market.get(key))
    return {'id':identity,'updated':time.time(),'website':next(iter(urls(links.get('homepage'))),''),
            'explorers':urls(links.get('blockchain_site')),'whitepaper':safe_url(links.get('whitepaper')),
            'repositories':urls((links.get('repos_url') or {}).get('github')),'description':' '.join(text.parts)[:1800],
            'categories':[str(item)[:100] for item in (body.get('categories') or [])[:12]],
            'platforms':{str(key)[:80]:str(value)[:150] for key,value in list((body.get('platforms') or {}).items())[:12] if value},
            'genesisDate':str(body.get('genesis_date') or '')[:30],'hashAlgorithm':str(body.get('hashing_algorithm') or '')[:80],
            'sentimentUp':finite(body.get('sentiment_votes_up_percentage')),'sentimentDown':finite(body.get('sentiment_votes_down_percentage')),
            'watchlists':finite(body.get('watchlist_portfolio_users')),'tickers':tickers,'metrics':metrics,
            'athDate':str((market.get('ath_date') or {}).get('usd') or '')[:40],
            'atlDate':str((market.get('atl_date') or {}).get('usd') or '')[:40]}


def _work():
    global WORKER,LAST_FETCH
    from services import market_data as market
    while True:
        with LOCK:
            if not PENDING:WORKER=None;return
            identity,app=PENDING.popitem(last=False);IN_FLIGHT.add(identity)
        time.sleep(max(0,12-(time.monotonic()-LAST_FETCH)))
        LAST_FETCH=time.monotonic()
        try:
            with app.app_context() if app else nullcontext():
                token=market.setting('COINGECKO_DEMO_API_KEY')
                body=market.http_json('https://api.coingecko.com/api/v3/coins/'+identity,
                                     {'localization':'false','tickers':'true','market_data':'true','community_data':'false','developer_data':'false','sparkline':'false'},
                                     {'x-cg-demo-api-key':token} if token else {})
                detail=clean_details(body,identity);market.persist_cache('coin-detail:'+identity,detail);market.remember('coin-detail:'+identity,detail)
        except Exception:
            with LOCK:RETRY[identity]=time.monotonic()+600
        finally:
            with LOCK:IN_FLIGHT.discard(identity)


def queue_details(identity):
    global WORKER
    with LOCK:
        now=time.monotonic()
        for key in list(RETRY):
            if RETRY[key]<now:RETRY.pop(key,None)
        if RETRY.get(identity,0)>now:return False
        if identity in IN_FLIGHT:return True
        if identity not in PENDING and len(PENDING)>=32:return False
        PENDING[identity]=current_app._get_current_object() if has_app_context() else None
        if WORKER is None:
            WORKER=threading.Thread(target=_work,name='coin-metadata',daemon=True);WORKER.start()
        return True
