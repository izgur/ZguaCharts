"""Read-only development evidence inspector, not a research gate or return study."""
from collections import Counter, defaultdict, OrderedDict
from datetime import datetime, timezone, timedelta
import hashlib
import json
import math
from pathlib import Path
import shutil
import subprocess
import threading
import time
from services import btc_display_journal

ROOT = Path(__file__).resolve().parents[1]
FIRST = '2026-11-03'
LAST = '2026-11-23'
LOCK = threading.Lock()
CACHE = OrderedDict()


def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def small(file):
    with file.open('rb') as stream:
        raw = stream.read(128 * 1024 + 1)
    if len(raw) > 128 * 1024:
        raise ValueError('Audit exceeds inspector read limit')
    return json.loads(raw)


def object_hashes(values):
    # Receipts use JSON.stringify; use that exact serializer, not Python float formatting.
    exe = shutil.which('node')
    if not exe:
        return None
    script = "const c=require('crypto');let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>process.stdout.write(JSON.stringify(JSON.parse(s).map(v=>c.createHash('sha256').update(JSON.stringify(v)).digest('hex')))));"
    try:
        result = subprocess.run([exe, '-e', script], input=json.dumps(values), text=True,
                                capture_output=True, timeout=5, check=True,
                                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        return json.loads(result.stdout)
    except (OSError, ValueError, subprocess.SubprocessError):
        return None


def audits(day, primary, proofs):
    reports = ROOT / 'reports/research-campaigns'
    items, objects, warnings, known = [], [], [], set()
    # A fixed development-date allowlist, never a caller-selected filesystem path.
    date = datetime.fromisoformat(FIRST)
    for _ in range(21):
        stamp = date.strftime('%Y%m%d')
        file = reports / ('collector-disagreement-audit-' + stamp + '.json')
        date += timedelta(days=1)
        if not file.exists():
            continue
        try:
            audit, receipt = small(file), small(Path(str(file) + '.receipt.json'))
            if audit.get('symbol') != 'BTCUSDT' or audit.get('paperOnly') is not True or audit.get('market') != 'spot':
                warnings.append('Audit scope mismatch: ' + file.name)
                continue
            observations = audit.get('observations', [audit])
            for observation in observations:
                minute = observation.get('primary', {}).get('minute')
                if not finite(minute):
                    continue
                observed_day = datetime.fromtimestamp(minute/1000, timezone.utc).strftime('%Y-%m-%d')
                if not FIRST <= observed_day <= LAST:
                    continue
                known.add(observed_day)
                if observed_day != day:
                    continue
                index = len(objects)
                objects.extend([audit, observation.get('primary'), observation.get('shadow')])
                items.append((observation, receipt, index, file.name, minute))
        except (OSError, ValueError, TypeError, AttributeError):
            warnings.append('Audit or receipt unreadable: ' + file.name)
    hashes = object_hashes(objects) if objects else []
    result = []
    for row, receipt, index, name, minute in items:
        receipt_ok = hashes is not None and hashes[index] == receipt.get('hash')
        copy_ok = hashes is not None and hashes[index+1] == row.get('primaryRowHash') and hashes[index+2] == row.get('shadowRowHash')
        original = primary.get(minute, [])
        original_hash = sha(original[0][1]) if len(original) == 1 else None
        publication = proofs.get(minute, [])
        available = publication[0].get('availableAt') if len(publication) == 1 else None
        proof_ok = len(publication) == 1 and publication[0].get('recordHash') == original_hash and finite(available) and minute+60000 <= available <= time.time()*1000
        p, s = row.get('primary', {}), row.get('shadow', {})
        result.append({'time': minute/1000, 'audit': name, 'auditReceiptVerified': receipt_ok,
                       'auditCopiesVerified': copy_ok,
                       'primaryRecordVerified': bool(original_hash and original_hash == row.get('primaryRowHash')),
                       'publicationReceiptVerified': proof_ok,
                       'primaryTrades': p.get('trades'), 'shadowTrades': s.get('trades'),
                       'buyDifferenceUSDT': p.get('buyNotional', 0)-s.get('buyNotional', 0),
                       'sellDifferenceUSDT': p.get('sellNotional', 0)-s.get('sellNotional', 0),
                       'publishedAt': available/1000 if finite(available) else None,
                       'shadowOriginalReRead': False, 'cause': 'Unconfirmed'})
    if hashes is None:
        warnings.append('Exact audit receipt verification unavailable')
    return result, warnings, sorted(known, reverse=True)


def build(day, now):
    start = datetime.fromisoformat(day).replace(tzinfo=timezone.utc).timestamp()
    end = min(start+86400, math.floor((now-75)/60)*60)
    source = ROOT / 'reports/market-flow-spot'
    raw, warnings = btc_display_journal.read(source / ('bybit-spot-'+day+'.jsonl'))
    availability, notes = btc_display_journal.read(source / ('availability-'+day+'.jsonl'))
    warnings.extend(notes)
    primary, proofs = defaultdict(list), defaultdict(list)
    for row, line in raw:
        minute = row.get('minute')
        if row.get('type') == 'minute' and row.get('source') == 'bybit' and row.get('category') == 'spot' and finite(minute) and minute % 60000 == 0:
            primary[minute].append((row, line))
    for row, _ in availability:
        minute = row.get('minute')
        if row.get('category') == 'spot' and finite(minute):
            proofs[minute].append(row)
    counts, gaps, delays = Counter(), [], []
    for t in range(int(start), int(end), 60):
        minute = t*1000
        rows, receipts = primary.get(minute, []), proofs.get(minute, [])
        state = 'Absent'
        if len(rows) > 1:
            state = 'Conflicting'
        elif rows:
            row, line = rows[0]
            state = 'Proven'
            if row.get('partial') is not False:
                state = 'Partial'
            elif any(not finite(row.get(k)) or row[k] < 0 for k in ('buyNotional', 'sellNotional')):
                state = 'Invalid'
            elif len(receipts) != 1 or receipts[0].get('recordHash') != sha(line) or not finite(receipts[0].get('availableAt')) or not (minute+60000 <= receipts[0]['availableAt'] <= now*1000):
                state = 'Unproven'
            else:
                delays.append((receipts[0]['availableAt']-minute-60000)/1000)
        counts[state] += 1
        if state != 'Proven':
            if gaps and gaps[-1]['state'] == state and gaps[-1]['end'] == t:
                gaps[-1]['end'] += 60
                gaps[-1]['minutes'] += 1
            else:
                gaps.append({'time': t, 'end': t+60, 'minutes': 1, 'state': state})
    disagreements, audit_notes, known_days = audits(day, primary, proofs)
    delays.sort()
    latest = max((t/1000 for t in primary if start <= t/1000 < end), default=None)
    return {'asOf': now, 'day': day, 'firstDay': FIRST, 'lastDay': min(LAST, datetime.fromtimestamp(now, timezone.utc).strftime('%Y-%m-%d')),
            'symbol': 'BTCUSDT', 'market': 'spot', 'readOnly': True, 'displayOnly': True,
            'reservedHoldoutConsumed': False, 'counts': dict(counts), 'expectedMinutes': max(0, int((end-start)/60)),
            'latestMinute': latest, 'gaps': sorted(gaps, key=lambda g: -g['minutes'])[:100], 'gapGroups': len(gaps),
            'disagreements': disagreements, 'knownAuditDays': known_days, 'publicationDelaySeconds': {'count': len(delays),
                'median': delays[len(delays)//2] if delays else None,
                'p95': delays[max(0, math.ceil(len(delays)*.95)-1)] if delays else None},
            'warnings': sorted(set(warnings+audit_notes))}


def snapshot(day=None):
    now = time.time()
    latest = min(LAST, datetime.fromtimestamp(now, timezone.utc).strftime('%Y-%m-%d'))
    day = day or latest
    try:
        parsed = datetime.strptime(day, '%Y-%m-%d').strftime('%Y-%m-%d')
    except (ValueError, TypeError):
        raise ValueError('Choose a development date in YYYY-MM-DD format') from None
    if parsed != day or not FIRST <= day <= latest:
        raise ValueError('Only November 3-23 development dates through today are available; validation is locked')
    with LOCK:
        saved = CACHE.get(day)
        if saved and now-saved['asOf'] < 60:
            return saved
        result = build(day, now)
        CACHE[day] = result
        CACHE.move_to_end(day)
        while len(CACHE) > 3:
            CACHE.popitem(last=False)
        return result
