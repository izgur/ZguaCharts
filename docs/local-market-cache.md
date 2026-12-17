# Local public-data cache and Neon transfer

## Local-Only Development (November 2026)

Development `.env` now sets `ZGUA_LOCAL_ONLY=1`. The shared storage layer masks
database URLs and blocks explicit PostgreSQL pool checkout before any connection.
Accounts use the existing `data/accounts.sqlite`; market data always uses the
local SQLite cache. Alerts use the existing local JSON backend. Restart any
already-running web/alert/market-data workers after changing this setting.
Remote diagnostic and cache-migration scripts also refuse connections in this mode.
Production settings are unchanged; production startup rejects local-only mode.
No Neon accounts or profiles are downloaded, deleted or synchronized. Existing
local accounts remain intact; a Neon-only login/profile is not automatically
available locally. Research candidates and flow files are unchanged.

The sections below describe the earlier market-cache-only migration, not the
current development account backend.

Development `.env` now explicitly selects `ZGUA_MARKET_CACHE_BACKEND=sqlite`.
Only the public market-data cache changes backend. Accounts, profiles, sessions,
backtest records and other PostgreSQL data are not migrated or bypassed.
Production environment files and Render configuration are unchanged.

The website and market-data worker share `reports/market-data/cache.sqlite3`.
SQLite uses WAL, bounded payloads, a5s busy timeout and explicit connection close.
It is disposable public-data storage, not an account backup. No Neon query is
made for a market-cache hit or miss in this mode; misses do not silently fall
back to PostgreSQL. Provider collection remains in the separate worker.

Likely previous traffic contributors:44 enabled historical snapshots versus a
32-entry memory cache, full JSON reads after eviction, and forced full rereads
of stale payloads. Bigger history payloads increase that traffic. This is a code
audit, not a measured attribution of Neon's billing counter. Exact account-wide
egress cannot be reconstructed from these logs.

Shared PostgreSQL cache revalidation now queries only the `updated` timestamp
and downloads the JSON again only when it changes, with a bounded10s recheck
cache. Local-cache revalidation reads the shared SQLite file, not the network.

The one-off public-cache migration is read-only and capped at128 rows/20MB. Neon
refused the attempted connection after the allowance warning, so public data was
rebuilt from original providers. No remote rows were deleted. Older snapshot-only
dominance observations remain in Neon; rebuilding current snapshots locally does
not recreate them. Retry the bounded migration when access resumes if needed.

Neon's free-plan public egress allowance is5GB per project per monthly billing
period. Exhaustion can suspend the project's compute until reset or upgrade:
https://neon.com/docs/introduction/plans
https://github.com/neondatabase/website/blob/main/content/faqs/free-plan-limits-and-quotas.md

No automatic paid upgrade was requested. Local public charts can work independently
of Neon, but existing account features still need the development project's
database to be accessible. Production uses its separately configured database.

Verification: `python -m unittest tests.test_local_market_cache tests.test_market_history tests.test_market_data`.
