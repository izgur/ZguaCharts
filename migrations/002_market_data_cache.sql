CREATE TABLE market_data_cache (
 cache_key TEXT PRIMARY KEY, payload TEXT NOT NULL, updated DOUBLE PRECISION NOT NULL
);
CREATE INDEX market_data_cache_updated ON market_data_cache(updated);
