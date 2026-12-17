"""Separate public-data collector. No orders, leverage or account changes."""
import argparse
import os
from pathlib import Path
import sys
import time

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--env-file',type=Path,default=ROOT/'.env')
    parser.add_argument('--once',action='store_true')
    parser.add_argument('--interval',type=int,default=300)
    parser.add_argument('--frames',default='4h')
    parser.add_argument('--symbols',default='BTCUSDT,ETHUSDT')
    args=parser.parse_args()
    from dotenv import dotenv_values
    os.environ.update({key:value for key,value in dotenv_values(args.env_file).items() if value is not None})
    from services.market_data import collect, collect_quotes, collect_market_leaders, read_cache, key_for, TTL, INTERVALS, GLOBAL_METRICS
    from services.market_data_catalog import catalog
    frames=args.frames.split(',');symbols=args.symbols.split(',')
    if not set(frames)<=set(INTERVALS) or not set(symbols)<={'BTCUSDT','ETHUSDT'} or args.interval<60:
        parser.error('Use supported frames/symbols and an interval of at least 60 seconds.')
    failures=0
    next_leaders=0
    next_extended=0
    while True:
        if time.time()>=next_extended:
            try:
                extended=read_cache('markets:top1250')
                if not extended or time.time()-extended['updated']>=3600: collect_market_leaders(1250)
                print('PASS extended market rankings / coingecko',flush=True)
            except Exception:
                print('UNAVAILABLE extended market rankings; previous snapshot retained.',flush=True)
            next_extended=time.time()+3600
        if time.time()>=next_leaders:
            try:
                cached=read_cache('markets:top200')
                if not cached or time.time()-cached['updated']>=900: collect_market_leaders()
                print('PASS top-200 / coingecko',flush=True)
            except Exception:
                print('UNAVAILABLE top-200 / coingecko; previous cache retained. A free COINGECKO_DEMO_API_KEY may be required.',flush=True)
            next_leaders=time.time()+900
        try:
            collect_quotes()
            print('PASS quotes / bybit / linear',flush=True)
        except Exception:
            failures+=1
            print('FAIL quotes / bybit; previous cache retained',flush=True)
        seen=set()
        for metric in catalog(bool(os.getenv('COINALYZE_API_KEY')))['metrics']:
            if not metric['available']: continue
            for symbol in symbols:
                for frame in frames:
                    identity=(metric['id'],'GLOBAL' if metric['id'] in GLOBAL_METRICS else symbol,'1d' if metric['id'] in GLOBAL_METRICS else frame)
                    if identity in seen: continue
                    seen.add(identity)
                    try:
                        cached=read_cache(key_for(metric['id'],symbol,frame))
                        needs_backfill=metric['id']=='funding' and frame=='1d' and not (cached or {}).get('historyBackfilled')
                        if cached and not needs_backfill and time.time()-cached['updated']<TTL.get(metric['id'],120):
                            print('FRESH '+' / '.join(identity),flush=True)
                            continue
                        collect(metric['id'],symbol,frame)
                        print('PASS '+' / '.join(identity),flush=True)
                    except Exception:
                        failures+=1
                        print('FAIL '+' / '.join(identity)+'; previous cache retained',flush=True)
                    time.sleep(1.6)
        if args.once: return 1 if failures else 0
        time.sleep(args.interval)


if __name__=='__main__': sys.exit(main())
