# BTC Event Execution-Cost Tails V1

Separate measurement diagnostic, not a strategy or a change to either frozen
prospective protocol. Run before November 24 UTC only:

```powershell
node scripts/report_btc_event_cost_tails_v1.js
node tests/btc_event_cost_tails_v1.js
```

Reads today's UTC event journal only, capped at 64 MiB. Verifies frozen protocol
sources and BTCUSDT spot scope. Saves exclusive dated JSON reports and hash
receipts under `btc-event-flow-prospective-v1/execution-cost-tails`.
The receipt hashes the exact complete-line journal prefix, report, and diagnostic
source; the report records imported source hashes. No prior report is rewritten.

For all six predetermined delays and 100/1,000/10,000 USDT sizes, reports nearest-
rank median/p95/p99, counts, and warnings below 100 observations. Signed gross,
reference Bybit global spot fee/net (0.1% per side), and EU fee/net sensitivity
(0.25% per side) appear alongside positive loss tails. Account fees are unverified.
Visible spread/depth is already included; no extra fixed slippage is added.

Buy VWAP changes are paired against offset zero. Each change is decomposed into
mid-price movement and changing buy spread/depth cost on the same baseline VWAP
denominator. Components add per observation, not across marginal percentiles.
These are scheduled quote measurements, not fills, strategy returns, or measured
network/execution latency.

Coverage starts with the day's first journal evidence, not midnight before the
recorder started. Every fully elapsed scheduled burst thereafter contributes to
the denominator, including wholly absent bursts. Missing samples, late scheduler
samples, stale/invalid books, insufficient visible depth, and unavailable paired
baselines remain explicit. No missing quote is imputed. Conditional observed
tails cannot establish that unobserved periods were cheap. Dependence between
samples means raw quote counts are not independent trading evidence.

No thresholds, hypotheses, source-pinned collectors, candidate states, reserved
holdouts, or strategy cost assumptions are changed. No scoring from November 24
onward is permitted by this diagnostic version.
