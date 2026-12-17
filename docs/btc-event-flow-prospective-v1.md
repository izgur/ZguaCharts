# BTC Event-Flow Prospective V1

User-authorized November 10, 2026 (Europe/Ljubljana). A separate BTCUSDT spot,
paper-only measurement and prospective comparison. The original six-cell study,
its source files, dates, reports, costs and candidates are unchanged.

## Fixed Dates And Scope

All boundaries are UTC:

- Calibration collection: starts after protocol registration, before development.
- Development: November 11 inclusive through November 24 exclusive.
- Blackout: November 24 inclusive through December 15 exclusive. No new outcome
  scoring in this period; the original study's reserved validation is not read.
- New validation: December 15 inclusive through December 30 at 23:00 exclusive.
- Validation assessment: only after that complete window ends, after development
  is sealed. December 30 at 23:00 UTC is December 31 at midnight Ljubljana time.
- Public collection ends no later than the existing December 30 23:00 UTC cap.
  No extension, orders, leverage or historical/final-holdout access is authorized.

The plan, source dependency hashes and receipt are saved under
`reports/research-campaigns/btc-event-flow-prospective-v1`. They were frozen
before the new collector started. No threshold or exit fitting is permitted.

## Three Comparisons

One predeclared hypothesis per intended timeframe: 15m, 1h and 4h. Names are
`Btc15mBookEventPressureProspectiveV1`, `Btc1hBookEventPressureProspectiveV1`
and `Btc4hBookEventPressureProspectiveV1`.

Baseline: nonnegative prior fifteen-minute price momentum. Filtered: the same
baseline plus strictly positive prior five-minute observed BBO-event OFI.
The shared features do not claim timeframe optimality. Decision cadence and
fixed holding horizon follow the named timeframe; no stop/target/exit grid.

At decision D, features use fifteen complete receiver-time minutes D-16m through
D-2m, with OFI on D-6m through D-2m. Every input needs a unique matching
post-append publication receipt strictly before D. Features and outcomes cannot
cross stage boundaries. Missing, partial, unproven or duplicate data are excluded.

Outcomes use first received-trade proxies within five seconds of the entry and
exit minute, with complete intervening minutes. These are not executable fills.
Gross, assumed global Bybit spot fees-only (0.1% per side), net with two bps
slippage per side, EU 0.25%-fee sensitivity and doubled costs are all disclosed
with counts. Actual account fees remain unverified. No maker fills are inferred.

Predeclared development/validation episode minima are 100/50 for 15m, 60/30 for
1h and 20/15 for 4h. These are NEW cadence-specific research review gates, not
changes to the original study's 100/50 gates. There are at most 78 scheduled 4h
decisions in the thirteen-day development window before feature/outcome losses;
the smaller 4h cohort is explicitly low-powered and diagnostic. All cells also
require seven/five distinct development/validation days, at least five day blocks,
positive adjusted doubled-cost absolute and matched primary-net excess lower
bounds in both stages. Three comparisons use alpha 0.05/3; this does not correct
the lifetime history of all earlier research. Passing permits manual research
review only, never strategy promotion or a trading-readiness claim.

## Measurement

The new public recorder subscribes to `orderbook.50.BTCUSDT` and
`publicTrade.BTCUSDT`. It applies the Cont/Kukanov/Stoikov best-bid/ask-change
equation to consecutive observed messages. This differs from static depth and
taker-notional imbalance. Bybit batches updates: the measurement does not
reconstruct every exchange event or distinguish a cancellation from execution.
Snapshot/reconnect/invalid-book minutes are partial. Complete minutes require
at least 55 fresh book-covered seconds, trade prices and OFI contributions.
Minute aggregates have post-append hash-matching availability receipts.

The recorder keeps five BBO contribution examples per minute, not a full event
archive. Arithmetic examples and fixture replay are checks, not proof of feed
completeness. A daily 64 MiB journal limit stops collection with a permanent
audit-required failure rather than silently dropping evidence.

Dense quote bursts are scheduled on EVERY receiver-clock minute, including all
15m/1h/4h boundaries, never selected by signals. Requested offsets are 0, 100,
250, 500, 1,000 and 2,000 milliseconds, with at most 75 milliseconds scheduler
delay and a maximum one-second quote age. Actual capture/receiver/exchange times,
visible depth and 100/1,000/10,000 USDT sweeps are retained. Missing offsets remain
missing. Observed delayed quote changes are not measured network latency or
guaranteed execution effects; clock offset and coalesced feed updates still apply.

Separate quality reports show sample counts, paired quote changes and same-book
gross/reference-fee views without adding fixed slippage twice. They do not score
strategy outcomes. Quality reporting is blocked from November 24 UTC.

## Operations

`node scripts/btc_event_flow_protocol_v1.js --prepare`

`node scripts/btc_event_flow_protocol_v1.js --checkpoint`

`node scripts/report_btc_event_flow_quality_v1.js`

Only after validation ends and development is sealed:

`node scripts/btc_event_flow_protocol_v1.js --validate`

The runner preserves completed artifacts, verifies receipts and rejects orphan
attempts. It uses exclusive stage locks and never opens original reserved data.

Start/reuse the hidden event supervisor:

`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-btc-collection-support.ps1 -Worker event-supervisor`

The dedicated identity-checking launcher and mutexes prevent duplicate instances.
It preserves active collectors, renews only absent/expired bounded intervals
inside the unchanged authorization and stops for permanent failures. No existing
guardian or collector was restarted. Data: `reports/market-event-flow-v1`.
Health: `config/local/btc-event-supervisor-health.json` and that data directory's
`status.json`. Runtime identities: `btc-event-supervisor-runtime.json` and
`btc-event-runtime.json` in `config/local`.

## Tests And Primary Sources

`node tests/btc_event_flow_v1.js`

`node tests/btc_event_flow_receipts_v1.js`

Tests cover bid/ask cases, reset behavior, deterministic schedules, causal
publication timing, stage alignment, empty costs, receipt corruption, duplicate
aggregates/proofs, unsafe scope, input tampering and early validation rejection.

- https://arxiv.org/abs/1011.6402
- https://bybit-exchange.github.io/docs/v5/websocket/public/orderbook
- https://bybit-exchange.github.io/docs/v5/websocket/public/trade

The cited empirical work studied equities and short-horizon price impact;
it does not establish a predictive or profitable BTC trading strategy.
