"""Audit fixed public catalogue URLs; never run this during a web request."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import sys
import time
import requests

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from services.market_data_catalog import SOURCES, METRICS, chart_link


def check(url):
    try:
        with requests.get(url,timeout=(4,10),stream=True,headers={'User-Agent':'Mozilla/5.0 ZguaCharts link-check'}) as response:
            text=next(response.iter_content(65536),b'').decode('utf-8',errors='replace').lower()
            broken=response.status_code in (404,410) or ('404 page not found' in text and '<title' in text)
            status='broken' if broken else 'reachable' if response.status_code==200 else 'unverified'
            return {'url':url,'resolved':response.url,'httpStatus':response.status_code,'status':status}
    except requests.RequestException:
        return {'url':url,'status':'unverified','reason':'Timeout, TLS, DNS or connection restriction'}


if __name__=='__main__':
    urls={url for row in SOURCES for url in row[3:5] if url}
    urls.update(chart_link(metric[0],symbol) for metric in METRICS for symbol in ('BTCUSDT','ETHUSDT'))
    with ThreadPoolExecutor(max_workers=4) as pool:
        rows=list(pool.map(check,sorted(urls)))
    report={'checkedAt':time.time(),'note':'HTTP audit only. JavaScript routes need separate rendered-page checks; blocked requests are unverified, not broken.', 'links':rows}
    output=ROOT/'reports'/'ui-checks'/'market-data-link-audit.json'
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,indent=2),encoding='utf-8')
    print(json.dumps({'checked':len(rows),'issues':[row for row in rows if row['status']!='reachable']},indent=2))
