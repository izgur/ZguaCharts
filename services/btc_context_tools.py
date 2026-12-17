"""Display arithmetic only; no research outcomes, providers or persistence."""
import math


def valid(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def totals(rows, start, step, quantity=False):
    group = [rows.get(t * 1000) for t in range(start, start + step, 60)]
    keys = ('buyNotional', 'sellNotional') + (('buyQty', 'sellQty') if quantity else ())
    if any(not r or any(not valid(r.get(k)) or r[k] < 0 for k in keys) for r in group):
        return None
    return {k: math.fsum(r[k] for r in group) for k in keys}


def cvd(rows, step, now):
    result, previous, cumulative = [], None, 0
    starts = sorted({int(t / 1000) // step * step for t in rows})
    for start in starts:
        if start + step > now - 75:
            continue
        values = totals(rows, start, step)
        if values is None:
            continue
        reset = previous is None or start != previous + step or start // 86400 != previous // 86400
        cumulative = (0 if reset else cumulative) + values['buyNotional'] - values['sellNotional']
        result.append({'time': start, 'value': cumulative, 'breakBefore': reset,
                       'reset': 'UTC day / loaded coverage start / gap' if reset else None})
        previous = start
    return result


def vwap(rows, step, now, anchor=None):
    session, anchored = [], []
    state = {}
    for stamp, row in sorted(rows.items()):
        t = int(stamp / 1000)
        if t + 60 > now - 75:
            continue
        day = t // 86400 * 86400
        for key, begin, output in [('session', day, session), ('anchor', anchor, anchored)]:
            if begin is None or t < begin:
                continue
            old = state.get(key)
            if old is None or old['begin'] != begin:
                old = state[key] = {'begin': begin, 'next': begin, 'notional': 0, 'qty': 0, 'broken': False, 'first': True}
            values = totals({stamp: row}, t, 60, quantity=True)
            if t != old['next'] or values is None:
                old['broken'] = True
            old['next'] = t + 60
            if old['broken']:
                continue
            old['notional'] += values['buyNotional'] + values['sellNotional']
            old['qty'] += values['buyQty'] + values['sellQty']
            if (t + 60) % step == 0 and old['qty'] > 0:
                output.append({'time': t + 60, 'value': old['notional'] / old['qty'],
                               'breakBefore': old['first']})
                old['first'] = False
    return session, anchored


def positioning(price, oi, step):
    # Candle labels are opens; compare the close ending at the OI snapshot time.
    prices = {p['time'] + step: p['value'] for p in price}
    points = {p['time']: p['value'] for p in oi}
    result = []
    for t, value in sorted(points.items()):
        previous = t - step
        if previous not in points or t not in prices or previous not in prices or points[previous] <= 0 or prices[previous] <= 0:
            continue
        pc, oc = 100 * (prices[t] / prices[previous] - 1), 100 * (value / points[previous] - 1)
        label = ('Price unchanged' if pc == 0 else 'Price up' if pc > 0 else 'Price down')
        label += ' / ' + ('OI unchanged' if oc == 0 else 'OI expanding' if oc > 0 else 'OI contracting')
        result.append({'time': t, 'priceChange': pc, 'oiChange': oc, 'label': label})
    return result[-24:]


def timeline(panels):
    events = []
    for panel in panels:
        if panel['id'] == 'funding':
            for series in panel['series']:
                events.extend({'time': p['time'], 'kind': 'Funding event', 'value': p['value'], 'unit': '%',
                               'partial': False, 'stale': panel['stale']} for p in series['data'])
        if panel['id'] == 'liquidations':
            for series in panel['series']:
                events.extend({'time': p['time'], 'kind': series['name'] + ' (' + panel['interval'] + ' bucket)',
                               'value': abs(p['value']), 'unit': 'USDT reference',
                               'partial': p.get('partial', False), 'stale': panel['stale']}
                              for p in series['data'] if p['value'])
    return sorted(events, key=lambda p: (p['time'], p['kind']), reverse=True)[:40]
