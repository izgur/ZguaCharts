# Plan 1: BTCUSDT 4h Only

Authorized November 19, 2026, Europe/Ljubljana. The user's one-timeframe decision
supersedes the proposed 1h/15m follow-up paths for NEW Plan 1 discovery. Existing
frozen multi-timeframe prospective studies continue unchanged; this is not a
request to stop, retune or rewrite them.

This implements the first bounded batch of
`docs/btc-continuous-research-plan-20261119.md`. No live trading, leverage,
candidate resets, Neon connection or collection extension is enabled.

## Six Specifications

All use intended 4h signals with real 5m execution, closed bars, next-open fills,
the existing 2.2 ATR initial stop, 5.5 ATR target, fixed trailing/breakeven rules,
two-bar minimum rule hold and 48-bar time stop. Initial stop-risk is 0.25%, one
long position, at most 100% cash exposure including fees and 10,000 notional.
Actual gap losses can exceed the initial stop-risk target.

1. `Btc4hPlan1BreakoutControlV1`: previous 20-bar high breakout, matching the old
   fixed-history baseline without renaming or changing that saved candidate.
2. `Btc4hPlan1CompressionBreakoutV1`: identical breakout plus previous-bar
   ATR14/close <= median of the 126 preceding ATR14/close observations. Both the
   breakout bar and previous setup bar are excluded from that reference median.
3. `Btc4hPlan1Momentum7dV1`: positive trailing 42-bar close return.
4. `Btc4hPlan1Momentum28dV1`: positive trailing 168-bar close return.
5. `Btc4hPlan1Momentum84dV1`: positive trailing 504-bar close return.
6. `Btc4hPlan1TrendControlV1`: unchanged EMA50/EMA200 trend and EMA20 reclaim
   control, retaining its original EMA50 rule exit.

The momentum variants have the same channel/time/protective exits as the
breakout, not a new fitted exit policy. Positive momentum can permit reentry
after an exit. They are momentum-gated risk tactics, NOT pure long/cash asset
allocations or exact reproductions of published academic strategies. Seven,
28 and 84 days are fixed calendar durations, not retrospectively optimal values.
There are four new specifications and two controls, six in the complete family.

## Data And Evidence Firewall

Reuse only the hash-verified BTC spot fixed-history snapshot. Warmup begins
September 23, 2021. Scoring is January 1, 2022 inclusive to October 6, 2025
exclusive, all UTC. Every bar at or after the cutoff is denied, conservatively
excluding documented historical/final and both prospective reserved periods.
No combined dataset containing their outcomes is opened by this runner.

All scored history has prior research exposure. A chronological rolling fold
is still reused DEVELOPMENT, never claimed to be fresh independent validation.
Signal aggregation is rechecked against the full contiguous 5m input. Prior
native-venue agreement is retained as provenance, not claimed re-downloaded.
The parent engine and all its datasets/reports remain unchanged. A separate
engine copy with the new rules adapter is source-pinned before market scoring.

## Economics And Gates

Four predeclared scenarios for every specification:

- Global spot: assumed taker fee 0.1% per side, slippage 2 bps per side.
- Doubled costs: fee 0.2% per side and slippage 4 bps per side.
- Separate 4h entry delay at original global costs.
- EU sensitivity: fee 0.25% per side, slippage 2 bps per side.

Actual account/entity fees are unverified. Gross and fees-only returns are cost
attributions on each costed run's position path, not independently resized
zero-cost simulations. Spot results do not use lower perpetual fees. Empty
cohorts have null gross/net rather than invented zero-profit observations.

The initial full-development screen requires >=100 trades, PF>=1.2, positive
net, <=15% drawdown, <=50% positive PnL in one winner, positive adjusted weekly
bootstrap lower bound, and positive doubled-cost/delayed net with <=15% DD.
Compression additionally requires a positive adjusted paired incremental bound
against the breakout control. Both bootstrap bounds use alpha 0.05/6 and 10,000
deterministic UTC-week resamples; they do not correct the unknown lifetime of
earlier searches. Drawdown includes both close and adverse intrabar risk marks.
OHLC cannot establish actual path, fill or available order-book capacity.

If nobody passes, the batch stops and explicitly skips rolling evaluation,
conditional exit research and future observation. It does not widen the grid.

If any candidate passes, the implemented conditional stage evaluates all six
rules with rolling 365-day training / 90-day tests, ending at the same cutoff.
Training-only family-median selection may choose cash. Initial survivors also
receive doubled-cost and delay test folds. The surviving rule needs >=100
rolling test trades, PF>=1.2, positive median fold, DD<=15%, positive adjusted
absolute and training-volatility-matched BTC incremental bounds, and positive
stress sums. Fixed-capital folds reset positions; no trade spans a boundary.
The benchmark's <=100% exposure is estimated only from training daily volatility;
it is not guaranteed to match realized test risk. Full-history 100% buy-and-hold
is separately labeled unmatched. Cash has zero return.

Any survivor is a manual research-review candidate only. New future confirmation
requires separate dates, compliance with every reservation and collection
authorization. No new paper observer or automatic trading promotion is launched.

## Operations

```powershell
$env:ZGUA_LOCAL_ONLY='1'
node tests/btc_plan1_v1.js
node scripts/btc_plan1_v1.js prepare
node scripts/btc_plan1_v1.js run
node scripts/btc_plan1_v1.js status
```

One exclusive `worker.lock` prevents duplicate batch instances. Each cell is a
hidden, network-disabled child with 1 GiB V8 heap, 32 MiB output cap and enforced
300-second timeout. One invocation admits no new cell after six hours.
Original collectors and paper processing are neither stopped nor restarted.

The registered plan pins source, isolated engine, admission and development
inputs. Every cell has an attempt marker and result receipt. Completed cells
resume by verification without recalculation; an interrupted cell requires
audit. There is no partial backtest stitching, incremental checkpoint import,
automatic orphan cleanup or threshold/code adjustment to finish a batch.
Completed final artifacts have a completion receipt. Source mismatches and
incomplete finalization refuse reuse rather than silently changing history.

Outputs: `reports/research-campaigns/btc-plan1-4h-v1/`:

- `plan.json`, `admission.json`, source snapshot and isolated engine.
- `cell-*.json`: metrics, trades, daily marks and cost/stress results.
- `trials.jsonl`: append-only evaluated-cell history, including failures.
- `trial-registry.json`: verified batch ledger and explicit prior-search caveat.
- `results.json`, `results.md`, `completion.json`: full matrix and decisions.
- `status.json`: replaceable operational status only, not a research receipt.

This is a resumable, bounded research process, not an always-on random optimizer.
A completed rejected batch remains rejected. A later batch needs a new written
causal hypothesis, prospective registration and cumulative selection accounting.
The existing public collection deadline remains December 30, 2026, 23:00 UTC.

## Admission Tests

Isolated fixtures cover past-only conditions, protected dates, corrupt receipts,
exclusive locks, resumption, orphan refusal, nullable empty cohorts, training-only
selection, deterministic uncertainty, independent stop/gap arithmetic, entry-bar
protection, fees/cash exposure, terminal accounting, missing/duplicate execution
refusal, delayed next-open fills and completed-trade prefix invariance.
No actual reserved outcome is used by these fixtures.
