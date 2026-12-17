import os
import unittest
from unittest.mock import patch

from flask import Flask
from services import storage, local_market_cache
from services.deployment import validate_environment


class LocalStorageBoundaryTests(unittest.TestCase):
    def test_local_mode_masks_inherited_and_app_database_urls(self):
        with patch.dict(os.environ, {"ZGUA_LOCAL_ONLY": "1", "DATABASE_URL": "postgresql://remote/db"}):
            self.assertFalse(storage.postgres_enabled())
            app = Flask(__name__)
            app.config.update(DATABASE_URL="postgresql://remote/other", DATABASE_URL_UNPOOLED="secret")
            with app.app_context():
                self.assertIsNone(storage.setting("DATABASE_URL"))
                self.assertIsNone(storage.setting("DATABASE_URL_UNPOOLED"))
                self.assertTrue(local_market_cache.enabled())

    def test_explicit_connection_is_blocked_before_pool_creation(self):
        with patch.dict(os.environ, {"ZGUA_LOCAL_ONLY": "1"}), \
                patch("psycopg2.pool.ThreadedConnectionPool") as pool:
            with self.assertRaises(storage.StorageUnavailable):
                with storage.postgres_database("postgresql://remote/db"):
                    self.fail("Must not yield")
            with self.assertRaises(storage.StorageUnavailable):
                storage._pool("postgresql://remote/db")
            pool.assert_not_called()

    def test_production_without_local_flag_is_unchanged(self):
        with patch.dict(os.environ, {"ZGUA_LOCAL_ONLY": "0", "DATABASE_URL": "postgresql://remote/db"}):
            self.assertTrue(storage.postgres_enabled())

    def test_production_rejects_local_only_mode(self):
        self.assertIn("ZGUA_LOCAL_ONLY", validate_environment({"ZGUA_ENV": "production", "ZGUA_LOCAL_ONLY": "1"}))


if __name__ == "__main__":
    unittest.main()
