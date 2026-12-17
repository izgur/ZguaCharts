"""Bounded reads of the separate public liquidation display journal."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json
import math
from services import btc_display_journal

ROOT = Path(__file__).resolve().parents[1]


def number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def panel(step, frame, now):
    root = ROOT / 'reports/market-liquidations-display'
    coverage, duplicates, buckets, warnings = {}, set(), {}, []
    observed, last_received = 0, None
    for offset in (1, 0):
        day = (datetime.fromtimestamp(now, timezone.utc) - timedelta(days=offset)).strftime('%Y-%m-%d')
        file = root / (day + '.jsonl')
        rows, issues = btc_display_journal.read(file, cap=16 * 1024 * 1024)
        warnings.extend('Liquidation journal exceeds display read cap' if issue == 'Journal exceeds display read limit'
                        else 'Malformed liquidation record omitted' for issue in issues)
        for row, _ in rows:
            if not isinstance(row, dict) or row.get('symbol') != 'BTCUSDT' or row.get('source') != 'bybit' or row.get('market') != 'linear' or row.get('displayOnly') is not True:
                continue
            if row.get('type') == 'coverage':
                minute = row.get('minute')
                if not number(minute) or minute % 60000 or not now - 172800 <= minute / 1000 < now:
                    continue
                if minute in coverage:
                    duplicates.add(minute)
                seconds = row.get('coveredSeconds')
                if number(seconds) and 0 <= seconds <= 60:
                    coverage[minute] = row.get('complete') is True and seconds == 60
                else:
                    coverage[minute] = False
            elif row.get('type') == 'liquidation':
                stamp, received = row.get('eventTime'), row.get('receivedAt')
                quantity, price = row.get('quantityBTC'), row.get('bankruptcyPriceUSDT')
                if not all(number(v) for v in (stamp, received, quantity, price)) or not now - 172800 <= stamp / 1000 <= now or quantity <= 0 or price <= 0 or row.get('positionSide') not in ('long', 'short') or not math.isfinite(quantity * price):
                    continue
                start = int(stamp / 1000) // step * step
                b = buckets.setdefault(start, {'long': 0, 'short': 0, 'events': 0})
                b[row['positionSide']] += quantity * price
                b['events'] += 1
                observed += 1
                last_received = max(last_received or 0, received / 1000)
    for minute in duplicates:
        coverage[minute] = False
    for minute in coverage:
        buckets.setdefault(int(minute / 1000) // step * step, {'long': 0, 'short': 0, 'events': 0})
    series = [{'name': 'Longs liquidated', 'color': '#f17d92', 'data': []},
              {'name': 'Shorts liquidated', 'color': '#73bcf3', 'data': []}]
    counts, complete_buckets, partial_buckets = [], 0, 0
    for start, b in sorted(buckets.items()):
        complete_minutes = sum(coverage.get(t * 1000) is True for t in range(start, start + step, 60))
        full = start + step <= now - 5 and complete_minutes == step // 60
        counts.append({'time': start, 'completeMinutes': complete_minutes, 'expectedMinutes': step // 60, 'reportedEvents': b['events'], 'complete': full})
        complete_buckets += int(full)
        partial_buckets += int(not full)
        # Zero is meaningful only during complete observed coverage. Partial event
        # totals remain visible as provisional lower-bound observations.
        if not full and not b['events']:
            continue
        for s, side in zip(series, ('long', 'short')):
            if not full and not b[side]:
                continue
            value = b[side] * (-1 if side == 'long' else 1)
            s['data'].append({'time': start, 'value': value, 'partial': not full,
                              'color': s['color'] + ('80' if not full else '')})
    status = {}
    try:
        file = root / 'status.json'
        if file.exists() and file.stat().st_size < 65536:
            status = json.loads(file.read_text())
    except (OSError, ValueError):
        warnings.append('Liquidation collector status unavailable')
    fresh = number(status.get('at')) and now - status['at'] / 1000 < 30 and status.get('connected') is True and status.get('subscribed') is True and not status.get('permanentError')
    return {'id': 'liquidations', 'name': 'Reported BTC liquidations', 'unit': 'USDT reference', 'interval': frame,
            'updated': status.get('at', 0) / 1000 if number(status.get('at')) else None, 'stale': not fresh,
            'series': series, 'reportedEvents': observed, 'completeBuckets': complete_buckets, 'partialBuckets': partial_buckets,
            'coverage': counts, 'warnings': sorted(set(warnings)), 'lastEventReceived': last_received,
            'collectionState': 'collecting' if fresh else 'stale / not collecting'}
