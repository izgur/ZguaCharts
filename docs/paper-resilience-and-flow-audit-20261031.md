# Reliability, Costs And Recorded Flow

## Reliability Changes Activated

Paper watch retries only recognized transient network/HTTP failures, separately
per candidate, using 5/15/45-second waits (four attempts maximum). Exhaustion
is logged as degraded and resumes at the next scheduled iteration. Three
consecutive failed iterations flag attention. A successful candidate is not
repeated merely because another candidate failed. Permanent errors such as
invalid JSON, state/storage failures and authorization failures stop the loop.
Malformed/empty watch configuration is no longer silently treated as success.

The underlying Bybit candle client preserves exhausted HTTP status so the
watcher can distinguish 429/5xx from permanent errors. Paper health snapshots
are atomically replaced at `config/local/paper-watch-health.json`.
HTTP requests also have a 30-second absolute deadline, an 8MB response bound,
and capped rate-limit waits. Non-JSON 5xx responses and exhausted Bybit 10006
rate limits retain retryable classification; storage/config failures do not.

The spot collector already reconnects itself. Its supervisor now remains
alive in degraded health during stale/disconnected data rather than exiting.
Clock and process mismatches are flagged; identity-launcher errors still fail
closed. The original 2026-11-06 stop deadline was preserved.

The paper launcher now has a mutex and unique stdout/stderr files per launch.
Daily iteration logs continue appending. Deployment stopped the verified paper
PID only in an idle, lock-free window and checked every candidate state hash
across the stop. No candidate identity, risk setting, checkpoint or handbrake
was reset. The spot collector itself was left running during supervisor reload.

## Cost Audit

Checked published official pages on 2026-10-31:

- [Global Bybit fee structure](https://www.bybit.com/en/help-center/article/Trading-Fee-Structure): published VIP0 crypto-crypto spot fees are 0.1% per side; perpetual taker fees are 0.055%.
- [Bybit EU spot fees](https://www.bybit.eu/en-EU/help-center/article/Bybit-Spot-Fees-Explained): the current entry-tier rate is 0.25%, with different volume/VIP tiers.

With the existing assumed 2 bps slippage per side, those spot scenarios are
approximately 24 and 54 bps round-trip respectively. They are NOT verified
account rates. The user's entity, volume tier and My Fee Rate remain unknown.
The perpetual reference is 15 bps before funding, not an interchangeable spot
cost assumption. The existing saved paper candidates use the linear feed;
their rates and states were not changed. Historical spot reports stay frozen.

Minute-mean observed spreads are descriptive, not a measured fill-price/impact
distribution. Narrow spreads do not remove fees or prove maker fills. No
discount, liquidity guarantee, leverage or instrument switch was assumed.

## Recorded Spot Flow Audit

The frozen snapshot contains only THREE distinct episode days with adequate
hash-matching publication evidence. Older raw data without this proof are
excluded; present-day flow is not attached to historical 2025 candles.

At each 15m decision, all feature minutes in a lagged 16-minute window must
have been published before that original decision. Compare a prior-price-up
baseline with the same baseline plus fixed five-minute taker imbalance >=0.5
and positive depth imbalance. Flow-only results are disclosed. No threshold
was fitted. Outcomes are 15/60-minute first-trade proxies with <=5s endpoint
lag, complete intervening minutes and modeled costs, not guaranteed fills.

The fixed combined rule produced zero training and one validation signal per
horizon. This is insufficient evidence, not proof that all flow ideas fail.
Exact day/price-bin matched comparisons and day-block uncertainty cannot make
this tiny sample adequate. No tactic experiment was started.

A companion audit uses all nonoverlapping eligible episodes to describe
continuous flow/price correlations, without selecting a threshold or claiming
statistical significance. Taker imbalance correlations were negative in the
small training/validation slices; depth correlations changed sign. This is a
reason to investigate, not to flip the trading rule after seeing the data.

## Next Evidence Gates

1. Confirm the account entity and actual fees without sharing API credentials.
2. Keep bounded public collection healthy; review the existing deadline before
   extending it. Do not fabricate missing publication history.
3. Repeat unchanged recorded-flow comparisons only with adequate new history:
   at least 14 distinct eligible days, >=100/50 filtered train/validation
   episodes and >=7/3 respective days. These are minimums, not promises.
4. Require positive net and incremental lower bounds before proposing another
   frozen tactic and separate fresh assessment. No reserved holdout is opened.

Artifacts: `reports/research-campaigns/btc-spot-flow-edge-v1/` contains the frozen
plan/snapshot, receipts, execution-cost audit, signal comparisons, continuous
diagnostics and rejection reasons. Deployment evidence is in
`reports/research-campaigns/paper-resilience-deployment-20261031.json`.
