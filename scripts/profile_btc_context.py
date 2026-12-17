"""Fixed-input, local-only display benchmark; no strategy/outcome evaluation."""
import argparse
import copy
import cProfile
from datetime import datetime, timedelta, timezone
import hashlib
import io
import json
import os
from pathlib import Path
import pstats
import sqlite3
import statistics
import sys
import threading
import time
import tracemalloc
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ['ZGUA_LOCAL_ONLY'] = '1'
from services import btc_context as context, btc_display_journal as journal, btc_liquidations as liquidations
from flask import Flask


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def write(file, value):
    file.parent.mkdir(parents=True, exist_ok=True)
    raw = value if isinstance(value, bytes) else (json.dumps(value, sort_keys=True, indent=2, allow_nan=False)+'\n').encode()
    with file.open('xb') as target:
        target.write(raw)
    return digest(raw)


def capture(folder):
    now = time.time()
    if not datetime(2026, 11, 3, tzinfo=timezone.utc).timestamp() <= now < datetime(2026, 11, 24, tzinfo=timezone.utc).timestamp():
        raise ValueError('Capture restricted to development; no reserved validation inputs')
    folder.mkdir(parents=True, exist_ok=False)
    files = {}
    for offset in (1, 0):
        day = (datetime.fromtimestamp(now, timezone.utc)-timedelta(days=offset)).strftime('%Y-%m-%d')
        for sub, name, cap in [('market-flow-spot', 'bybit-spot-'+day+'.jsonl', 32*1024*1024),
                               ('market-flow', 'bybit-linear-flow-'+day+'.jsonl', 32*1024*1024),
                               ('market-liquidations-display', day+'.jsonl', 16*1024*1024)]:
            source = ROOT/'reports'/sub/name
            if not source.exists():
                continue
            with source.open('rb') as stream:
                raw = stream.read(cap+1)
            if len(raw) > cap:
                raise ValueError('Input exceeds existing display cap')
            raw = raw[:raw.rfind(b'\n')+1]
            relative = 'reports/'+sub+'/'+name
            files[relative] = write(folder/'inputs'/relative, raw)
    status = ROOT/'reports/market-liquidations-display/status.json'
    if status.exists():
        raw = status.read_bytes()
        if len(raw) > 65536:
            raise ValueError('Status oversized')
        name = 'reports/market-liquidations-display/status.json'
        files[name] = write(folder/'inputs'/name, raw)
    payloads = {}
    cache = ROOT/'reports/market-data/cache.sqlite3'
    with sqlite3.connect('file:'+cache.as_posix()+'?mode=ro', uri=True) as db:
        for metric in ('price', 'oi', 'funding', 'basis'):
            for frame in ('1h', '4h'):
                key = metric+':BTCUSDT:'+frame
                row = db.execute('SELECT payload FROM market_cache WHERE cache_key=?', (key,)).fetchone()
                payloads[key] = json.loads(row[0]) if row else None
    files['payloads.json'] = write(folder/'inputs/payloads.json', payloads)
    sources = {}
    for name in ('btc_context.py', 'btc_display_journal.py', 'btc_liquidations.py'):
        raw = (ROOT/'services'/name).read_bytes()
        sources[name] = write(folder/'baseline-source'/name, raw)
    write(folder/'manifest.json', {'version': 1, 'symbol': 'BTCUSDT', 'displayOnly': True, 'localOnly': True,
                                 'now': now, 'files': files, 'baselineSources': sources,
                                 'scope': 'Display parsing/arithmetic only; no strategy returns, searches or holdouts. Multi-symbol source bytes retained solely to replay existing BTC filtering cost.'})


def reset():
    with journal.LOCK:
        journal.CACHE.clear()
    with context.LOCK:
        context.CACHE.clear()


def cached_hit_contention(now):
    app = Flask(__name__)
    app.register_blueprint(context.blueprint)
    entered, release, hit_done = threading.Event(), threading.Event(), threading.Event()
    hit_ms, errors = [], []
    def slow(frame, timestamp, anchor=None):
        entered.set()
        if not release.wait(5):
            raise ValueError('Fixture timeout')
        return {'asOf': now, 'frame': frame}
    def request(url, hit=False):
        try:
            start = time.perf_counter()
            with app.test_client() as client:
                response = client.get(url)
                if response.status_code != 200:
                    errors.append(response.status_code)
            if hit:
                hit_ms.append((time.perf_counter()-start)*1000)
                hit_done.set()
        except Exception as error:
            errors.append(type(error).__name__)
    reset()
    context.CACHE[('4h', None)] = {'asOf': now, 'frame': '4h'}
    with patch.object(context, 'build', side_effect=slow):
        miss = threading.Thread(target=request, args=('/api/market-data/btc-context?interval=1h',))
        hit = threading.Thread(target=request, args=('/api/market-data/btc-context?interval=4h', True))
        miss.start()
        if not entered.wait(3):
            raise ValueError('Fixture builder did not start')
        hit.start()
        independent = hit_done.wait(.25)
        release.set()
        miss.join(5)
        hit.join(5)
        if miss.is_alive() or hit.is_alive() or errors:
            raise ValueError('Fixture failed: '+repr(errors))
    return {'cachedHitCompletedWhileOtherKeyBuildBlocked': independent, 'cachedHitMs': hit_ms[0],
            'note': 'Isolated blocked-builder fixture, not measured provider latency or production throughput.'}


def run(folder, stage):
    manifest = json.loads((folder/'manifest.json').read_bytes())
    if not manifest.get('localOnly') or manifest.get('symbol') != 'BTCUSDT':
        raise ValueError('Invalid scope')
    for name, expected in manifest['files'].items():
        if digest((folder/'inputs'/name).read_bytes()) != expected:
            raise ValueError('Fixed input hash mismatch')
    now, timings, hashes = manifest['now'], {}, {}
    payloads = json.loads((folder/'inputs/payloads.json').read_bytes())
    with patch.object(context, 'ROOT', folder/'inputs'), patch.object(liquidations, 'ROOT', folder/'inputs'), \
            patch.object(context.local_market_cache, 'enabled', return_value=True), \
            patch.object(context.local_market_cache, 'read', side_effect=lambda key: copy.deepcopy(payloads.get(key))), \
            patch.object(context.time, 'time', return_value=now):
        for frame in ('1h', '15m', '4h'):
            for mode in ('cold', 'warm'):
                samples = []
                if mode == 'warm':
                    context.build(frame, now)
                for _ in range(3):
                    if mode == 'cold':
                        reset()
                    start = time.perf_counter()
                    result = context.build(frame, now)
                    samples.append((time.perf_counter()-start)*1000)
                timings[frame+'-'+mode] = {'ms': samples, 'medianMs': statistics.median(samples)}
            raw = json.dumps(result, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()
            hashes[frame] = digest(raw)
            if stage == 'before':
                write(folder/('expected-'+frame+'.json'), raw)
            elif raw != (folder/('expected-'+frame+'.json')).read_bytes():
                raise ValueError('Snapshot output changed: '+frame)
        reset()
        profiler = cProfile.Profile()
        profiler.enable()
        context.build('1h', now)
        profiler.disable()
        output = io.StringIO()
        pstats.Stats(profiler, stream=output).strip_dirs().sort_stats('cumulative').print_stats(25)
        reset()
        tracemalloc.start()
        context.build('1h', now)
        peak = tracemalloc.get_traced_memory()[1]
        tracemalloc.stop()
        contention = cached_hit_contention(now)
    sources = {name: digest((ROOT/'services'/name).read_bytes()) for name in manifest['baselineSources']}
    write(folder/(stage+'.json'), {'stage': stage, 'fixedNow': now, 'timings': timings, 'outputHashes': hashes,
                                  'trackedPeakBytesSeparateInstrumentedColdBuild': peak, 'profile': output.getvalue(),
                                  'contention': contention, 'journalStats': journal.stats(), 'sources': sources,
                                  'limitations': ['Application-cache cold, not OS/filesystem cold.', 'Same immutable input bytes/as-of for both versions; captures are not atomic across feeds.', 'Three timing samples per case; host load/browser/observer activity and profiler overhead affect results.', 'Tracked Python allocation peak is a separate instrumented run, not whole-process or host RAM.', 'No strategy, execution or profitability conclusion.']})
    print(json.dumps({'stage': stage, 'mediansMs': {k: round(v['medianMs'], 2) for k, v in timings.items()}, 'contention': contention}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder', type=Path)
    parser.add_argument('--capture', action='store_true')
    parser.add_argument('--stage', choices=('before', 'after'), required=True)
    args = parser.parse_args()
    folder = args.folder.resolve()
    if not folder.is_relative_to(ROOT/'reports/ui-checks'):
        raise ValueError('Benchmark artifacts must stay under reports/ui-checks')
    if args.capture:
        capture(folder)
    run(folder, args.stage)
