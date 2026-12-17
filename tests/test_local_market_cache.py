import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
from services import local_market_cache as local
from services import market_data as market


class LocalMarketCacheTests(TestCase):
    def test_unchanged_postgres_cache_checks_timestamp_not_payload(self):
        payload={'updated':1}
        with market.LOCK: market.RECHECKED.pop('version-test',None)
        with patch.object(local,'enabled',return_value=False),patch.object(market,'cache_uses_postgres',return_value=True),patch.object(market,'database') as db,patch.object(market,'read_cache') as read:
            db.return_value.__enter__.return_value.execute.return_value.fetchone.return_value={'updated':1}
            self.assertIs(market.refresh_shared_cache('version-test',payload),payload)
            read.assert_not_called()
            self.assertIn('SELECT updated',db.return_value.__enter__.return_value.execute.call_args.args[0])

    def test_roundtrip_across_connections_and_update(self):
        with tempfile.TemporaryDirectory() as d,patch.object(local,'filename',return_value=Path(d)/'cache.sqlite3'):
            self.assertIsNone(local.read('test'))
            local.write('test',{'updated':1,'series':[1]})
            self.assertEqual(local.read('test')['series'],[1])
            local.write('test',{'updated':2,'series':[2]})
            self.assertEqual(local.read('test')['series'],[2])

    def test_local_mode_never_reads_or_writes_postgres(self):
        with tempfile.TemporaryDirectory() as d,patch.object(local,'filename',return_value=Path(d)/'cache.sqlite3'),patch.object(local,'enabled',return_value=True),patch.object(market,'database') as db:
            market.persist_cache('local-test',{'updated':1,'value':7})
            with market.LOCK: market.MEMORY.pop('local-test',None)
            self.assertEqual(market.read_cache('local-test')['value'],7)
            self.assertIsNone(market.read_cache('local-missing'))
            self.assertFalse(market.cache_uses_postgres())
            db.assert_not_called()
