"""Display-only BTC context. Never reads campaign results or evaluates outcomes."""
from datetime import datetime, timezone, timedelta
from pathlib import Path
import json
import math
import threading
import time

from flask import Blueprint, jsonify, render_template, request, make_response
from services import local_market_cache
from services.market_data import read_cache
from services.btc_liquidations import panel as liquidation_panel
from services.btc_context_tools import cvd, vwap, positioning, timeline
from services import btc_display_journal

blueprint = Blueprint('btc_context', __name__)
ROOT = Path(__file__).resolve().parents[1]
FRAMES = {'15m': 900, '1h': 3600, '4h': 14400}
LOCK = threading.Lock()
BUILD_LOCK = threading.Lock()
BUILD_WAIT_SECONDS = 5
CACHE = {}


def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def minute_rows(folder, prefix, now):
    rows, conflicts, warnings = {}, set(), []
    day = datetime.fromtimestamp(now, timezone.utc)
    for offset in (1, 0):
        date = (day - timedelta(days=offset)).strftime('%Y-%m-%d')
        file = ROOT / 'reports' / folder / (prefix + date + '.jsonl')
        parsed, notes = btc_display_journal.read(file)
        warnings.extend(notes)
        for row, _ in parsed:
            stamp = row.get('minute')
            if not finite(stamp) or stamp % 60000 or not now - 172800 <= stamp / 1000 <= now - 75:
                continue
            if stamp in rows:
                conflicts.add(stamp)
            rows[stamp] = row
    return {t: r for t, r in rows.items() if t not in conflicts and r.get('partial') is False}, sorted(set(warnings))


def aggregate(rows, step, now):
    buckets = {}
    for stamp, row in rows.items():
        start = int(stamp / 1000) // step * step
        if start + step > now - 15:
            continue
        buckets.setdefault(start, []).append(row)
    result = []
    for start, group in sorted(buckets.items()):
        valid = [r for r in group if all(finite(r.get(k)) and r[k] >= 0 for k in ('buyNotional', 'sellNotional'))]
        if len(valid) != step // 60:
            continue
        buy, sell = sum(r['buyNotional'] for r in valid), sum(r['sellNotional'] for r in valid)
        if buy + sell > 0:
            result.append({'time': start, 'value': 100 * (buy - sell) / (buy + sell)})
    return result


def clean(data, now):
    return sorted({int(p['time']): float(p['value']) for p in data
                   if finite(p.get('time')) and finite(p.get('value')) and now - 172800 <= p['time'] <= now}.items())


def build(frame, now, anchor=None):
    step = FRAMES[frame]
    panels = []
    for metric, label, unit in [('price', 'BTC perpetual price', 'USDT'), ('oi', 'Open interest', 'BTC'),
                                ('funding', 'Funding per event', '%'), ('basis', 'Perpetual / spot basis', '%')]:
        native = '4h' if frame == '4h' else '1h'
        key = f'{metric}:BTCUSDT:{native}'
        payload = local_market_cache.read(key) if local_market_cache.enabled() else read_cache(key)
        points = clean((payload or {}).get('series', [{}])[0].get('data', []), now)
        # Funding is event-timed, never resampled to the selected candle interval.
        if metric != 'funding':
            points = [(t, v) for t, v in points if t + FRAMES[native] <= now]
        updated = (payload or {}).get('updated')
        panels.append({'id': metric, 'name': label, 'unit': unit, 'interval': 'event' if metric == 'funding' else native,
                       'updated': updated, 'stale': not finite(updated) or now - updated > 900,
                       'series': [{'name': label, 'data': [{'time': t, 'value': v} for t, v in points]}]})
        if metric == 'oi':
            changes = [{'time': b[0], 'value': (b[1] / a[1] - 1) * 100} for a, b in zip(points, points[1:])
                       if b[0] - a[0] == FRAMES[native] and a[1] > 0]
            panels.append({'id': 'oi-change', 'name': 'Open-interest change', 'unit': '%', 'interval': native,
                           'updated': updated, 'stale': panels[-1]['stale'], 'series': [{'name': 'OI change', 'data': changes}]})
    flow, cumulative, latest, warnings = [], [], [], []
    linear_rows = {}
    for folder, prefix, name in [('market-flow-spot', 'bybit-spot-', 'Spot'), ('market-flow', 'bybit-linear-flow-', 'Perpetual')]:
        rows, notes = minute_rows(folder, prefix, now)
        flow.append({'name': name, 'data': aggregate(rows, step, now)})
        cumulative.append({'name': name + ' CVD', 'data': cvd(rows, step, now)})
        latest.append(max(rows, default=0) / 1000 or None)
        warnings.extend(notes)
        if name == 'Perpetual':
            linear_rows = rows
            # Recent real closes extend cached display history, without filling gaps.
            recent = {}
            for stamp, row in sorted(rows.items()):
                start = int(stamp / 1000) // step * step
                if stamp / 1000 == start + step - 60 and start + step <= now - 15 and finite(row.get('lastPrice')):
                    recent[start] = row['lastPrice']
            if frame == '15m':
                panels[0]['series'][0]['data'] = [{'time': t, 'value': v} for t, v in sorted(recent.items())]
            else:
                merged = {p['time']: p['value'] for p in panels[0]['series'][0]['data']}
                merged.update(recent)
                panels[0]['series'][0]['data'] = [{'time': t, 'value': v} for t, v in sorted(merged.items())]
            panels[0].update(interval=frame, stale=not latest[-1] or now - latest[-1] > 180,
                             updated=latest[-1])
    panels.insert(3, {'id': 'pressure', 'name': 'Spot / perpetual taker pressure', 'unit': '% signed notional',
                     'interval': frame, 'updated': min((v for v in latest if v), default=None),
                     'stale': any(v is None or now - v > 180 for v in latest), 'series': flow})
    try:
        panels.insert(4, liquidation_panel(step, frame, now))
    except (OSError, ValueError, TypeError):
        panels.insert(4, {'id': 'liquidations', 'name': 'Reported BTC liquidations', 'unit': 'USDT reference', 'interval': frame,
                          'stale': True, 'updated': None, 'series': [{'name': 'Longs liquidated', 'data': []}, {'name': 'Shorts liquidated', 'data': []}],
                          'reportedEvents': 0, 'completeBuckets': 0, 'partialBuckets': 0, 'warnings': ['Liquidation journal unavailable']})
    pressure = next(p for p in panels if p['id'] == 'pressure')
    panels.insert(4, {'id': 'cvd', 'name': 'Spot / perpetual cumulative delta', 'unit': 'USDT signed',
                     'interval': frame, 'updated': pressure['updated'], 'stale': pressure['stale'], 'series': cumulative})
    session, anchored = vwap(linear_rows, step, now, anchor)
    panels.insert(1, {'id': 'vwap', 'name': 'Perpetual VWAP', 'unit': 'USDT', 'interval': frame,
                     'updated': latest[-1], 'stale': not latest[-1] or now - latest[-1] > 180,
                     'series': [{'name': 'UTC session VWAP', 'data': session}, {'name': 'Anchored VWAP', 'data': anchored}]})
    price = panels[0]['series'][0]['data']
    oi = next(p for p in panels if p['id'] == 'oi')
    pairs = positioning(price, oi['series'][0]['data'], FRAMES[oi['interval']]) if frame != '15m' else []
    return {'symbol': 'BTCUSDT', 'source': 'Bybit', 'displayOnly': True, 'asOf': now, 'frame': frame,
            'from': now - 172800, 'to': now, 'panels': panels, 'warnings': sorted(set(warnings)),
            'positioning': pairs, 'events': timeline(panels), 'anchor': anchor,
            'positioningStale': panels[0]['stale'] or oi['stale']}


@blueprint.get('/btc-context')
def page():
    embedded = request.args.get('embed') == '1'
    response = make_response(render_template('btc-context.html', embedded=embedded))
    if embedded:
        response.headers['Content-Security-Policy'] = "frame-ancestors 'self'; base-uri 'self'; object-src 'none'"
        response.headers['X-Frame-Options'] = 'SAMEORIGIN'
    return response


@blueprint.get('/api/market-data/btc-context')
def data():
    started = time.perf_counter()
    frame = request.args.get('interval', '1h')
    if frame not in FRAMES:
        return jsonify(error='Choose 15m, 1h or 4h'), 400
    anchor = request.args.get('anchor')
    now = time.time()
    if anchor is not None:
        try:
            anchor = int(anchor)
        except ValueError:
            return jsonify(error='Anchor must be a UTC minute'), 400
        if anchor % 60 or not now - 172800 <= anchor <= now - 135:
            return jsonify(error='Choose a completed UTC minute within the last 48 hours'), 400
    key = (frame, anchor)
    with LOCK:
        cached = CACHE.get(key)
        hit = bool(cached and now - cached['asOf'] < 30)
    if not hit:
        if not BUILD_LOCK.acquire(timeout=BUILD_WAIT_SECONDS):
            response = jsonify(error='Context snapshot busy; please retry')
            response.status_code = 503
            response.headers['Retry-After'] = '1'
            response.headers['Cache-Control'] = 'no-store'
            return response
        try:
            now = time.time()
            with LOCK:
                cached = CACHE.get(key)
                hit = bool(cached and now - cached['asOf'] < 30)
            # Serialize builders, but let already cached requests pass independently.
            if not hit:
                cached = build(frame, now, anchor)
                with LOCK:
                    CACHE[key] = cached
                    while len(CACHE) > 6:
                        del CACHE[next(iter(CACHE))]
        except (OSError, ValueError, IndexError, TypeError):
            return jsonify(error='Context snapshots unavailable; no provider request was made'), 503
        finally:
            BUILD_LOCK.release()
    response = jsonify(cached)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['Server-Timing'] = f'context;dur={(time.perf_counter()-started)*1000:.2f}'
    response.headers['X-Context-Cache'] = 'hit' if hit else 'miss'
    return response


@blueprint.get('/api/market-data/btc-context/quality')
def quality():
    from services.btc_data_quality import snapshot
    try:
        result = snapshot(request.args.get('day'))
    except ValueError as error:
        return jsonify(error=str(error)), 400
    except (OSError, TypeError, KeyError):
        return jsonify(error='Quality evidence unavailable; original records were not changed'), 503
    return jsonify(result)


@blueprint.get('/api/market-data/btc-context/health')
def health():
    import os
    if os.environ.get('ZGUA_LOCAL_ONLY') != '1':
        return jsonify(error='Health overview is available in local-only development'), 404
    from services.btc_context_health import snapshot
    response = jsonify(snapshot())
    response.headers['Cache-Control'] = 'no-store'
    return response
