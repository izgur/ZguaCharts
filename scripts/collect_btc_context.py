"""Bounded local display-cache refresh; not a research worker."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ['ZGUA_LOCAL_ONLY'] = '1'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ends-at', required=True)
    args = parser.parse_args()
    end = datetime.fromisoformat(args.ends_at.replace('Z', '+00:00')).timestamp()
    auth = json.loads((ROOT / 'config/local/btc-research-collection-authorization.json').read_text())
    cap = min(datetime.fromisoformat(auth['endsAt'].replace('Z', '+00:00')).timestamp(),
              datetime(2026, 12, 30, 23, tzinfo=timezone.utc).timestamp())
    if auth['symbol'] != 'BTCUSDT' or auth['paperOnly'] is not True or auth['publicDataOnly'] is not True or not time.time() < end <= min(cap, time.time() + 7 * 86400):
        raise ValueError('Invalid display collection deadline')
    from services.market_data import collect
    from services.local_market_cache import read
    status_file = ROOT / 'reports/market-data/btc-context-status.json'
    status_file.parent.mkdir(parents=True, exist_ok=True)
    while time.time() < end - 120:
        errors = []
        for frame in ('1h', '4h'):
            for metric in ('price', 'oi', 'funding', 'basis'):
                if time.time() >= end - 120:
                    return
                try:
                    old = read(f'{metric}:BTCUSDT:{frame}')
                    if not old or time.time() - old['updated'] >= 300:
                        collect(metric, 'BTCUSDT', frame)
                except Exception as error:
                    errors.append(f'{metric}/{frame}: {type(error).__name__}')
                time.sleep(.2)
        status_file.write_text(json.dumps({'at': time.time(), 'pid': os.getpid(), 'displayOnly': True,
                                          'localOnly': True, 'symbol': 'BTCUSDT', 'endsAt': end, 'errors': errors}))
        time.sleep(max(0, min(300, end - time.time() - 120)))


if __name__ == '__main__':
    main()
