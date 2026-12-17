"""Bounded, process-local display cache. Never writes journal evidence."""
from collections import OrderedDict
import json
import threading
import time

LOCK = threading.Lock()
CACHE = OrderedDict()
STATS = {'reads': 0, 'hits': 0, 'bytesRead': 0, 'parseMs': 0}
CAP = 32 * 1024 * 1024


def read(file, cap=CAP):
    try:
        info = file.stat()
    except FileNotFoundError:
        return [], []
    signature = (info.st_size, info.st_mtime_ns, info.st_dev, info.st_ino)
    if info.st_size > cap:
        return [], ['Journal exceeds display read limit']
    with LOCK:
        key = (str(file.resolve()), cap)
        cached = CACHE.get(key)
        if cached and cached[0] == signature:
            STATS['hits'] += 1
            CACHE.move_to_end(key)
            return cached[1], cached[2]
        start = time.perf_counter()
        with file.open('rb') as stream:
            raw = stream.read(cap + 1)
        if len(raw) > cap:
            return [], ['Journal exceeds display read limit']
        rows, warnings = [], set()
        for line in raw[:raw.rfind(b'\n') + 1].splitlines():
            try:
                row = json.loads(line)
            except (ValueError, UnicodeDecodeError):
                warnings.add('Malformed journal row omitted')
                continue
            if isinstance(row, dict) and row.get('symbol') == 'BTCUSDT':
                rows.append((row, line))
        STATS['reads'] += 1
        STATS['bytesRead'] += len(raw)
        STATS['parseMs'] += (time.perf_counter() - start) * 1000
        after = file.stat()
        if signature == (after.st_size, after.st_mtime_ns, after.st_dev, after.st_ino) and len(raw) <= 8*1024*1024 and len(rows) <= 4000:
            CACHE[key] = (signature, rows, sorted(warnings))
            CACHE.move_to_end(key)
            while len(CACHE) > 8 or sum(entry[0][0] for entry in CACHE.values()) > 16*1024*1024:
                CACHE.popitem(last=False)
        return rows, sorted(warnings)


def stats():
    with LOCK:
        return {**STATS, 'cacheEntries': len(CACHE)}
