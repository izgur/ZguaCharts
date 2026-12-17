# BTC Timeframe Transfer Lab

The five BTC 15m price-action tactic families are also tested separately on 1h
and 4h. These are unvalidated hypotheses, not promoted trading tactics. A failure
on one timeframe does not delete a family or any prior result.

- BTCUSDT Bybit **spot only**, long-only, real 5m execution; no live orders or leverage.
- Twenty predeclared configurations per timeframe, with the original ATR and
  candle-count settings. No reserved-period tuning or relaxed evidence gates.
- Names carry their signal timeframe, e.g. `Btc1hTrendPullbackV1` and
  `Btc4hTrendPullbackV1`. This does not mean either timeframe is proven best.
- 1h uses completed 4h context; 4h uses completed daily context. Warmup is
  400 1h / 600 4h candles. Session VWAP still resets at midnight UTC.
- Historical windows match the 15m experiment. Extra warmup is downloaded from
  the same spot venue. Aggregation from complete 5m bars must match native venue
  1h/4h OHLC. Missing data fails rather than silently shortening the experiment.
- Each experiment contains a frozen engine copy and dataset with hashes. The
  active 15m engine and code hash are unchanged. The adapter refuses existing
  destinations and fails when an expected engine source fragment changes.
- Run sequentially to limit memory and API concurrency: development (100 training
  evaluations), 20 development-only ablations, then frozen forward observation.
- Validation and final holdout remain explicit, eligibility-gated actions. The
  watcher cannot run them or promote a candidate. Comparing more timeframes is
  another selection decision, not independent proof of profitability. The shared
  historical periods are not globally unseen market history.

Prepare once from an eligible parent with unopened reserved stages:

```powershell
node scripts/btc_timeframe_lab.js 1h reports/research-campaigns/btc15m-priceaction-v2 reports/research-campaigns/btc-1h-priceaction-v1
node scripts/btc_timeframe_lab.js 4h reports/research-campaigns/btc15m-priceaction-v2 reports/research-campaigns/btc-4h-priceaction-v1
powershell -NoProfile -File scripts/start-btc-timeframes.ps1
```

The identity-safe launcher starts one hidden supervisor. Per-timeframe reports
and `watch-status.json` are stored in the corresponding experiment directory.
Its 15-minute polling cadence does not change signal timeframes: it only scores
fully closed 1h/4h candles. Interrupted development/ablation requires an audit;
the supervisor never overwrites a consumed stage.

Test adapter isolation, timeframe naming, causal context, execution and scope:

```powershell
node tests/btc_timeframe_lab.js
```
