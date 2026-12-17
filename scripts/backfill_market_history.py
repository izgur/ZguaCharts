"""Bounded public-data backfill; preserves existing snapshots on provider failure."""
import json
import os
from pathlib import Path
import sys
import time
from datetime import datetime, timezone

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))


def coverage(payload):
    stamps=[p['time'] for series in (payload or {}).get('series',[]) for p in series['data']]
    return {'points':len(set(stamps)), 'from':min(stamps) if stamps else None, 'to':max(stamps) if stamps else None}


def main():
    from dotenv import dotenv_values
    os.environ.update({k:v for k,v in dotenv_values(ROOT/'.env').items() if v is not None})
    from services.market_data import collect, read_cache, key_for, GLOBAL_METRICS
    from services.market_data_catalog import catalog, CONTEXT_METRICS
    report={'startedAt':datetime.now(timezone.utc).isoformat(),'scope':'Public dashboard data only; no research or trading changes','results':[]}
    target=ROOT/'reports/market-history-backfill-20261024.json'
    seen=set()
    for metric in catalog(bool(os.getenv('COINALYZE_API_KEY')))['metrics']:
        for symbol in ('BTCUSDT','ETHUSDT'):
            for frame in ('1d','4h','1h'):
                key=key_for(metric['id'],symbol,frame)
                if key in seen: continue
                seen.add(key)
                before=coverage(read_cache(key))
                row={'key':key,'before':before}
                if not metric['available']:
                    row.update(status='unavailable',reason=metric.get('reason','External provider only'),after=before)
                elif metric['id'] in CONTEXT_METRICS:
                    row.update(status='snapshot-only',reason='Current CoinGecko integration has no historical global-cap series. No incompatible backfill substituted.',after=before)
                    if not before['points']:
                        try: row['after']=coverage(collect(metric['id'],symbol,frame))
                        except Exception: row['reason']+=' Current snapshot temporarily unavailable.'
                else:
                    try:
                        payload=collect(metric['id'],symbol,frame)
                        row.update(status='collected',after=coverage(payload),note=payload['note'])
                    except Exception as error:
                        row.update(status='failed',error=type(error).__name__,after=coverage(read_cache(key)))
                    time.sleep(.4)
                report['results'].append(row)
                target.write_text(json.dumps(report,indent=2),encoding='utf-8')
                print(row['status'],key,before['points'],'->',row['after']['points'],flush=True)
    report['completedAt']=datetime.now(timezone.utc).isoformat()
    target.write_text(json.dumps(report,indent=2),encoding='utf-8')


if __name__=='__main__': main()
