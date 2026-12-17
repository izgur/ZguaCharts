"""Optional shared local cache for public datasets, never account storage."""
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from services.storage import setting, local_storage_only


def enabled():
    return local_storage_only() or setting('ZGUA_MARKET_CACHE_BACKEND','postgres') == 'sqlite'


def filename():
    return Path(__file__).resolve().parents[1]/'reports'/'market-data'/'cache.sqlite3'


def read(key):
    file=filename()
    if not file.exists(): return None
    with closing(sqlite3.connect(file,timeout=5)) as db, db:
        db.execute('CREATE TABLE IF NOT EXISTS market_cache (cache_key TEXT PRIMARY KEY,payload TEXT NOT NULL,updated REAL NOT NULL)')
        row=db.execute('SELECT payload FROM market_cache WHERE cache_key=?',(key,)).fetchone()
    return json.loads(row[0]) if row else None


def write(key,payload):
    file=filename();file.parent.mkdir(parents=True,exist_ok=True)
    encoded=json.dumps(payload,allow_nan=False)
    if len(encoded.encode())>2000000: raise ValueError('Local public cache payload too large')
    with closing(sqlite3.connect(file,timeout=5)) as db, db:
        db.execute('PRAGMA journal_mode=WAL')
        db.execute('CREATE TABLE IF NOT EXISTS market_cache (cache_key TEXT PRIMARY KEY,payload TEXT NOT NULL,updated REAL NOT NULL)')
        db.execute('INSERT INTO market_cache VALUES (?,?,?) ON CONFLICT(cache_key) DO UPDATE SET payload=excluded.payload,updated=excluded.updated',(key,encoded,payload['updated']))
