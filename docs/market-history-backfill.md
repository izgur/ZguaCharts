# Dashboard history backfill

The 2026-10-24 development backfill extends existing compatible provider datasets,
without touching strategies, paper candidates, credentials or production settings.
Run `scripts/backfill_market_history.py` with the project's Python environment.
It reads the ignored local `.env`; no connection strings or API keys are logged.

## Implemented

- Bybit price, spot/perpetual turnover ratio and price basis: up to four pages of
  actual candles, separately for1h/4h/1d and BTCUSDT/ETHUSDT dashboard contexts.
- Open interest and long/short account ratios: backward timestamp pagination,
  at most4,000 observations. Daily OI is no longer restricted to200 days.
- Funding: paginated first backfill for intraday views too; preserve existing
  daily funding history. Daily values remain the last event per UTC day, not sums.
- Deribit IV: follow documented continuation timestamps;4h values still require
  complete hourly UTC buckets. Missing hours are not interpolated.
- Fear & Greed: request4,000 daily observations rather than2,000.
- Stablecoins: keep provider daily history within the same4,000-point budget.
- Key-enabled Coinalyze daily metrics: request a longer daily range; actual
  access and provider retention still apply. No key is created or purchased.
- Normal refreshes for backfilled Bybit/Deribit histories fetch the recent tail;
  compatible older observations are merged before saving. Window-relative CVD
  is deliberately not merged because its zero origin can change between fetches.

Storage stays bounded:4,000 points per series,32 in-process cache entries,
2MB payload guard, existing shared PostgreSQL cache. These are dashboard datasets,
not raw order books or strategy research candle files. The initial backfill runs
in a separate process; ordinary production web requests still do not call providers.

## Honest remaining limits

BTC/ETH/top-two/USDT dominance and total/ex-BTC/ex-BTC-ETH market cap still use
CoinGecko current global snapshots. The current adapter cannot backfill them.
CoinGecko's documented historical global-market-cap endpoint uses a Pro API key:
https://docs.coingecko.com/reference/global-market-cap-chart
Coinranking also documents historical global-cap/dominance as Professional:
https://coinranking.com/api/features/global-market-stats

No paid subscription, scraping workaround or approximate reconstructed market
universe is silently substituted. Individual coin market-cap histories alone
cannot reconstruct the historical total market cap. The existing seven snapshot
series remain available and continue accumulating daily observations.

All-available means all observations actually stored, bounded as above. Choosing
five years is not a promise that the provider has five years for every metric,
instrument and resolution. The API returns actual coverage and limitations.

## Verification

`python -m unittest tests.test_market_data tests.test_market_history`

The run receipt is `reports/market-history-backfill-20261024.json`, with before/
after counts, timestamps, and per-dataset unavailable/failure statuses. On failure
the previous cache is retained. Resume/rerun is safe: existing history is merged.
