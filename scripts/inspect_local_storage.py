"""Read-only local database diagnostics; never print connection credentials."""
import json
import sys
from pathlib import Path
from urllib.parse import urlparse

from dotenv import dotenv_values
import psycopg2

root = Path(__file__).resolve().parents[1]
configuration = dotenv_values(root / '.env')
if configuration.get('ZGUA_LOCAL_ONLY') == '1':
    print(json.dumps({'localOnly': True, 'accountsBackend': 'sqlite', 'remoteConnectionAttempted': False}))
    sys.exit(0)
local = configuration.get('DATABASE_URL')
production = dotenv_values(root / '.env.production').get('DATABASE_URL')
print(json.dumps({'localUsesPostgres': bool(local),
                  'localUsesNeon': bool(local and 'neon.tech' in (urlparse(local).hostname or '')),
                  'sameLocalAndProductionEndpoint': bool(local and production and urlparse(local).hostname == urlparse(production).hostname)}))
if local:
    with psycopg2.connect(local, connect_timeout=10) as connection:
        connection.set_session(readonly=True)
        with connection.cursor() as cursor:
            cursor.execute('SELECT pg_database_size(current_database())')
            print(json.dumps({'databaseBytes': cursor.fetchone()[0]}))
            cursor.execute('SELECT relname,pg_total_relation_size(relid),n_live_tup FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 8')
            print(json.dumps({'largestTables': cursor.fetchall()}))
