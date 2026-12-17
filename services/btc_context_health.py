"""Local-only read-only operations view; never evaluates research outcomes."""
from datetime import datetime, timezone
from pathlib import Path
import ctypes
import hashlib
import json
import math
import os
import re
import threading
import time

ROOT = Path(__file__).resolve().parents[1]
LOCK = threading.Lock()
CACHE = None
HARD_END = '2026-12-30T23:00:00Z'
WORKERS = (
    ('paper', 'Paper watcher', 'paper-watcher', 'config/local/paper-watch-health.json', 600),
    ('linear', 'Perpetual collector', 'flow-collector', 'config/local/bounded-linear-health.json', 120),
    ('spot', 'Spot collector', 'btc-spot-flow', 'reports/market-flow-spot/status.json', 120),
    ('shadow', 'Execution shadow', 'btc-shadow', 'reports/market-execution-shadow/status.json', 120),
    ('event', 'Event-flow collector', 'btc-event', 'reports/market-event-flow-v1/status.json', 120),
    ('spot-supervisor', 'Spot supervisor', 'btc-spot-flow-supervisor', 'config/local/btc-spot-flow-supervisor-status.json', 120),
    ('guardian', 'Spot guardian', 'btc-guardian', 'config/local/btc-continuity-health.json', 120),
    ('recovery', 'Paper / perpetual recovery', 'btc-recovery', 'config/local/btc-worker-recovery-health.json', 120),
    ('event-supervisor', 'Event supervisor', 'btc-event-supervisor', 'config/local/btc-event-supervisor-health.json', 120),
    ('context', 'Context display cache', 'btc-context', 'reports/market-data/btc-context-status.json', 900),
    ('liquidations', 'Liquidation display', 'btc-liquidations-display', 'reports/market-liquidations-display/status.json', 120),
)


def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def stamp(value):
    if finite(value):
        return value/1000 if value > 100000000000 else value
    try:
        parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
        return parsed.timestamp() if parsed.tzinfo else None
    except (ValueError, TypeError, AttributeError, OverflowError):
        return None


def read_json(relative):
    # Only callers' fixed paths are accepted; no request-supplied file names.
    try:
        with (ROOT/relative).open('rb') as source:
            raw = source.read(65537)
        if len(raw) > 65536:
            return None
        value = json.loads(raw.decode('utf-8-sig'))
        return value if isinstance(value, dict) else None
    except (OSError, ValueError, UnicodeError):
        return None


def publication(now):
    """Tail receipt metadata only, never price/flow outcomes or raw quotes."""
    days = [datetime.fromtimestamp(now-offset, timezone.utc).strftime('%Y-%m-%d') for offset in (0, 86400)]
    candidates = []
    for day in days:
        try:
            with (ROOT/'reports/market-flow-spot'/('availability-'+day+'.jsonl')).open('rb') as source:
                source.seek(0, 2)
                offset = max(0, source.tell()-16384)
                source.seek(offset)
                lines = source.read(16384).split(b'\n')
            for line in lines[1 if offset else 0:-1]:
                try:
                    row = json.loads(line)
                except (ValueError, UnicodeError):
                    continue
                if not isinstance(row, dict):
                    continue
                minute, available = row.get('minute'), row.get('availableAt')
                if row.get('symbol') == 'BTCUSDT' and row.get('category') == 'spot' and isinstance(row.get('recordHash'), str) and re.fullmatch(r'[a-f0-9]{64}', row['recordHash']) and finite(minute) and finite(available) and minute % 60000 == 0 and minute+60000 <= available <= now*1000:
                    candidates.append((minute/1000, available/1000))
        except OSError:
            continue
    latest = max(candidates, default=None)
    return {'minute': latest[0] if latest else None, 'availableAt': latest[1] if latest else None,
            'state': 'Publication recent' if latest and now-latest[0] <= 180 else 'Publication stale' if latest else 'Unknown',
            'originalRecordVerified': False}


def audit_findings(session):
    folder = ROOT/'reports/research-campaigns/btc-operational-review-v1'
    try:
        candidates = sorted(folder.glob(session+'-*-completed'), key=lambda p: p.name, reverse=True)[:20]
        for path in candidates:
            if path.is_symlink() or not path.is_dir():
                continue
            result_file, proof_file = path/'report.json', path/'receipt.json'
            if result_file.stat().st_size > 2097152 or proof_file.stat().st_size > 65536:
                continue
            raw = result_file.read_bytes()
            report, proof = json.loads(raw), json.loads(proof_file.read_bytes())
            if not isinstance(report, dict) or not isinstance(proof, dict):
                continue
            completion = proof.get('completionReceipt')
            if report.get('symbol') != 'BTCUSDT' or report.get('paperOnly') is not True or report.get('localOnly') is not True or report.get('partial') is not False or proof.get('resultHash') != hashlib.sha256(raw).hexdigest() or not isinstance(completion, dict) or completion.get('inputHash') != proof.get('inputHash') or completion.get('manifestHash') != proof.get('manifestHash') or any(not isinstance(proof.get(k), str) or not re.fullmatch(r'[a-f0-9]{64}', proof[k]) for k in ('inputHash', 'manifestHash')) or not isinstance(report.get('originalSummary'), dict) or any(not isinstance(report.get(k), list) for k in ('timingArtefacts', 'observerReadFailures', 'pollEndHealthWarnings')):
                continue
            return {'state': 'Saved completed review', 'receipt': 'Result receipt checked; inputs not re-read',
                    'samples': report.get('originalSummary', {}).get('sampleCount'),
                    'timingArtefacts': len(report.get('timingArtefacts', [])), 'readFailures': len(report.get('observerReadFailures', [])),
                    'healthWarnings': len(report.get('pollEndHealthWarnings', [])), 'conclusion': report.get('conclusion')}
    except (OSError, ValueError, TypeError, KeyError):
        pass
    return {'state': 'Completed review unavailable or unverified'}


def windows_ticks(value):
    if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?Z', value):
        return None
    try:
        whole = datetime.strptime(value[:19], '%Y-%m-%dT%H:%M:%S')
        delta = whole-datetime(1601, 1, 1)
        fraction = value[20:-1] if '.' in value else ''
        return (delta.days*86400+delta.seconds)*10000000+int(fraction.ljust(7, '0') or '0')
    except ValueError:
        return None


def native_identity(pid):
    if os.name != 'nt':
        return {'state': 'Unknown'}
    from ctypes import wintypes
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.GetProcessTimes.argtypes = [wintypes.HANDLE]+[ctypes.POINTER(wintypes.FILETIME)]*4
    kernel.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
    kernel.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
    handle = kernel.OpenProcess(0x1000, False, pid)
    if not handle:
        return {'state': 'Absent' if ctypes.get_last_error() == 87 else 'Unknown'}
    try:
        code = wintypes.DWORD()
        if not kernel.GetExitCodeProcess(handle, ctypes.byref(code)):
            return {'state': 'Unknown'}
        if code.value != 259:
            return {'state': 'Absent'}
        created, exited, system, user = (wintypes.FILETIME() for _ in range(4))
        image, size = ctypes.create_unicode_buffer(32768), wintypes.DWORD(32768)
        if not kernel.GetProcessTimes(handle, ctypes.byref(created), ctypes.byref(exited), ctypes.byref(system), ctypes.byref(user)) or not kernel.QueryFullProcessImageNameW(handle, 0, image, ctypes.byref(size)):
            return {'state': 'Unknown'}
        return {'state': 'Observed', 'path': image.value, 'ticks': (created.dwHighDateTime << 32)+created.dwLowDateTime}
    finally:
        kernel.CloseHandle(handle)


def identity(runtime):
    if not runtime or not isinstance(runtime.get('pid'), int) or isinstance(runtime['pid'], bool) or not 0 < runtime['pid'] <= 4294967295:
        return 'Unknown'
    executable = next((runtime.get(k) for k in ('executable', 'nodePath', 'shellPath') if isinstance(runtime.get(k), str)), None)
    ticks = windows_ticks(runtime.get('startedAt'))
    if not executable or ticks is None:
        return 'Unknown'
    try:
        observed = native_identity(runtime['pid'])
    except (OSError, ValueError, AttributeError):
        return 'Unknown'
    if observed['state'] != 'Observed':
        return observed['state']
    return 'Verified' if os.path.normcase(executable) == os.path.normcase(observed['path']) and ticks == observed['ticks'] else 'Mismatch'


def worker(item, now):
    key, name, runtime_name, health_path, grace = item
    runtime = read_json('config/local/'+runtime_name+'-runtime.json')
    health = read_json(health_path)
    if health and health.get('symbol', 'BTCUSDT') != 'BTCUSDT':
        health = None
    at = stamp((health or {}).get('at'))
    fresh = at is not None and -5 <= now-at <= grace
    message = stamp((health or {}).get('lastMessageAt'))
    end = stamp((runtime or {}).get('endsAt'))
    state = 'Unknown'
    if health:
        if not fresh:
            state = 'Stale' if at is not None and at <= now else 'Unknown'
        elif health.get('attentionRequired') is True or health.get('phase') in ('failed', 'attention-required', 'permanent-error') or health.get('errors'):
            state = 'Attention required'
        elif health.get('connected') is False:
            state = 'Reconnecting'
        elif health.get('subscribed') is False:
            state = 'Subscription pending'
        elif message is not None:
            state = 'Messages recent' if -5 <= now-message <= 60 else 'Messages stale' if message <= now else 'Unknown'
            if state == 'Messages recent' and health.get('bookReady') is False:
                state = 'Book not ready'
        else:
            state = 'Status recent'
        if key == 'linear' and health.get('phase') == 'running':
            state = 'Lifecycle record only'
        if key not in ('paper', 'context') and runtime and isinstance(health.get('pid'), int) and health['pid'] != runtime.get('pid'):
            state = 'Status identity differs'
    return {'id': key, 'name': name, 'process': identity(runtime), 'wrapper': bool((runtime or {}).get('boundedWrapper')) or key == 'context',
            'status': state, 'statusAt': at, 'messageAt': message, 'endsAt': end, 'intervalExpired': end is not None and end <= now,
            'reconnects': health.get('reconnects') if health and isinstance(health.get('reconnects'), int) and not isinstance(health.get('reconnects'), bool) and health['reconnects'] >= 0 else None}


def schedule(now):
    stages = [
        ('Original development', '2026-11-03T00:00:00Z', '2026-11-24T00:00:00Z', 'Development only'),
        ('Original validation', '2026-11-24T00:00:00Z', '2026-12-15T00:00:00Z', 'Locked until December 15 UTC'),
        ('Event development', '2026-11-11T00:00:00Z', '2026-11-24T00:00:00Z', 'Development only'),
        ('Event validation', '2026-12-15T00:00:00Z', HARD_END, 'Locked until full window ends'),
    ]
    result = []
    for name, start, end, policy in stages:
        start, end = stamp(start), stamp(end)
        validation = 'validation' in name
        state = 'Scheduled' if now < start else 'Window elapsed' if now >= end else 'In window'
        if validation:
            state = 'Locked' if now < end else 'Window elapsed; manual review only'
        result.append({'name': name, 'from': start, 'to': end, 'state': state, 'policy': policy})
    return result


def build(now):
    from services import btc_data_quality
    workers = [worker(item, now) for item in WORKERS]
    coverage = {'state': 'Unavailable', 'day': None}
    try:
        evidence = btc_data_quality.snapshot()
        coverage = {'state': 'Recorded development evidence', 'day': evidence['day'], 'asOf': evidence['asOf'],
                    'counts': evidence['counts'], 'expectedMinutes': evidence['expectedMinutes'], 'gapGroups': evidence['gapGroups'],
                    'latestMinute': evidence['latestMinute'], 'disagreements': len(evidence['disagreements']),
                    'verifiedDisagreements': sum(all(r.get(k) is True for k in ('auditReceiptVerified', 'auditCopiesVerified', 'primaryRecordVerified', 'publicationReceiptVerified')) for r in evidence['disagreements']),
                    'warnings': evidence['warnings']}
    except (OSError, ValueError, TypeError, KeyError):
        pass
    runtime = read_json('config/local/btc-operational-audit-runtime.json')
    session = (runtime or {}).get('session', '')
    audit = {'state': 'Unknown', 'process': identity(runtime), 'endsAt': stamp((runtime or {}).get('endsAt')), 'samples': None}
    if isinstance(session, str) and re.fullmatch(r'\d{8}T\d{6}Z', session):
        status = read_json('reports/research-campaigns/btc-operational-audit-v1/'+session+'/status.json')
        at = stamp((status or {}).get('at'))
        if status:
            phase = status.get('phase')
            recent = at is not None and -5 <= now-at <= 150
            audit.update(state='Completed; findings not loaded' if phase == 'completed' else 'Attention required' if phase == 'failed' else 'Observing' if phase == 'observing' and recent else 'Stale / unavailable',
                         asOf=at, samples=status.get('samples') if isinstance(status.get('samples'), int) and not isinstance(status.get('samples'), bool) and 0 <= status['samples'] <= 1441 else None)
            if phase == 'completed' and audit['endsAt'] is not None and now >= audit['endsAt']:
                audit['findings'] = audit_findings(session)
            else:
                audit['findings'] = {'state': 'Final review pending'}
    authorization = read_json('config/local/btc-research-collection-authorization.json')
    authorized_end = stamp((authorization or {}).get('endsAt'))
    valid = authorization and authorization.get('symbol') == 'BTCUSDT' and authorization.get('paperOnly') is True and authorization.get('publicDataOnly') is True and authorization.get('authorizesTrading') is False and authorization.get('authorizesHoldoutEvaluation') is False and authorized_end is not None and authorized_end <= stamp(HARD_END)
    return {'asOf': now, 'symbol': 'BTCUSDT', 'localOnly': True, 'readOnly': True, 'workers': workers, 'coverage': coverage,
            'publication': publication(now), 'schedule': schedule(now), 'collectionEnd': authorized_end if valid else None, 'authorizationVerified': bool(valid), 'audit': audit,
            'limitations': ['Process identity is separate from message freshness and publication integrity.', 'Wrapper identity does not verify every child process.', 'Status recent does not prove feed completeness.', 'Coverage is dated development evidence, never validation or a strategy qualification.', 'Audit completion does not establish causation or automatically verify findings.']}


def snapshot():
    global CACHE
    if os.environ.get('ZGUA_LOCAL_ONLY') != '1':
        raise PermissionError('Local-only health view')
    now = time.time()
    with LOCK:
        if CACHE is None or not 0 <= now-CACHE['asOf'] < 10:
            CACHE = build(now)
        return CACHE
