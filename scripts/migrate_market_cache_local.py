"""One bounded read-only copy of public cache rows, never users or credentials."""
import json
import os
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))


def main():
    from dotenv import dotenv_values
    os.environ.update({k:v for k,v in dotenv_values(ROOT/'.env').items() if v is not None})
    if os.environ.get('ZGUA_LOCAL_ONLY') == '1':
        print('Remote migration disabled in local-only development mode; no connection attempted.')
        return 2
    from services import local_market_cache as local
    import psycopg2
    if not local.enabled(): raise ValueError('Local cache mode must be enabled first')
    try:
        with psycopg2.connect(os.environ['DATABASE_URL'],connect_timeout=5,options='-c statement_timeout=10000') as db:
            db.set_session(readonly=True)
            with db.cursor() as cursor:
                cursor.execute('SELECT count(*),coalesce(sum(octet_length(payload::text)),0) FROM market_data_cache')
                count,size=cursor.fetchone()
                if count>128 or size>20000000: raise ValueError('Public cache exceeds one-off migration bound')
                cursor.execute('SELECT cache_key,payload FROM market_data_cache')
                rows=cursor.fetchall()
        from services.market_data import points
        for key,payload in rows:
            incoming=json.loads(payload) if isinstance(payload,str) else payload
            existing=local.read(key)
            if existing:
                newer,older=(existing,incoming) if existing['updated']>=incoming['updated'] else (incoming,existing)
                incoming=dict(newer)
                if key.startswith('cvd:'):
                    incoming=newer
                elif newer.get('series'):
                    incoming['series']=[]
                    for series in newer['series']:
                        row=dict(series)
                        old=next((s for s in older.get('series',[]) if s.get('name')==row.get('name') and s.get('unit')==row.get('unit')),None)
                        if old: row['data']=points((p['time'],p['value']) for p in old['data']+row['data'])
                        incoming['series'].append(row)
            local.write(key,incoming)
        print(json.dumps({'copiedPublicCacheRows':len(rows),'payloadBytes':int(size),'accountsCopied':False,'remoteDataDeleted':False}))
    except psycopg2.Error:
        print('Neon unavailable; no remote data changed. Local public cache can be rebuilt from providers.')
        return 2
    return 0


if __name__=='__main__':sys.exit(main())
