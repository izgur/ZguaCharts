# Historical Entry-Quality Audit

BTCUSDT only. Existing intended 15m/1h/4h hypotheses are inspected; no new
indicator grid, live-data strategy trial, or reserved-stage command is run.

## Why Some Processes Read Live Data

The V3 and V4 strategy comparisons used saved historical spot 5m candles.
Separate live public-data collectors preserve order-flow evidence that cannot
be recreated from OHLC candles. Existing frozen paper observers check future
behavior without real orders. Neither substitutes for historical testing.
This audit runs entirely from local historical snapshots.

## Independent Engine Checks

Nine hand-calculated cases cover three timeframes: protective stop and target
touched in one 5m bar (stop wins), adverse gap through a stop (open fill), and
stop reached in the entry bar. Independent arithmetic checks next-open entry,
EMA-smoothed ATR, position quantity, cash exposure, fees, slippage, stop/target
fills and ending cash against all 54 existing V4 cells. Reports show examples
and assumptions, not just an internal cash-reconciliation assertion.

ATR in this engine uses EMA(14) true range, not Wilder smoothing. Risk sizing
is a price-distance budget; gaps and transaction costs can exceed that budget.
5m OHLC cannot establish the actual path when stop and target both occur.
Endpoint marks are reported separately from actionable exits. None of these
checks prove real liquidity or guaranteed fills.

## Entry Quality Before Exit Optimization

Use qualified flat-state opportunities, including those blocked by portfolio
occupancy, from all nine frozen V4 configurations. At the next signal open,
measure unit-cash long spot returns to fixed opens 1, 4 and 16 signal bars later.
The primary horizon is four bars, fixed before this diagnostic. Record gross,
normal-cost and doubled-cost returns, plus high/low favorable and adverse
excursions inside the horizon. Excursions are retrospective descriptions,
not achievable PnL or ingredients of an entry rule.

Each rule/block/horizon uses chronological nonoverlapping episodes. Missing
execution bars and incomplete outcomes are rejected, never shortened to the
last available candle. Entries and exits must both remain inside the same
original reused-development block. No reserved boundary is crossed.

## Benchmarks And Gate

Compare with two pools: all eligible signal times (random entries) and a fresh
20-bar-high close breakout. Match exact calendar-week and causal higher-frame
regime counts, horizon, cost and nonoverlap. Use 100 fixed seeds; if fewer than
80 complete matched draws exist, report unavailable rather than loosen matching.

Use 5,000 paired weekly bootstrap replicates, including benchmark draw variation,
with one-sided alpha 0.05/54 for the nine rules, three horizons and two blocks.
Primary-horizon advancement requires both blocks to have at least 30 episodes,
six calendar weeks, positive doubled-cost absolute lower bound, and positive
excess lower bounds over both matched benchmarks. Secondary horizons cannot
rescue a failed primary test. These are conservative exploratory diagnostics,
not independent validation; matched comparisons do not erase prior selection.

## Conditional Exit Stage And Fresh Evidence

Only eligible entries earn three fixed existing-engine comparisons: four-bar
time-capped baseline, 2R-target variant with trailing/break-even disabled, and
1.5-ATR trailing variant. All retain existing protective/soft exits, so the
target variant is not mislabeled as a pure target-only strategy. Each is run
on both blocks under normal/doubled costs and delayed entry. No ideal exits,
parameter grid or automatic winning-exit promotion.

Without a passing entry, save an explicit skipped-exits decision. A separate
fresh-data protocol proposal remains blocked. If one qualifies, its rule and
exit must be frozen before any fresh assessment; the proposal uses earliest
next UTC day, maximum 84 days and minimum 100 trades, with review rather than
automatic promotion. The existing final holdout stays unopened.

Run:

```powershell
node scripts/btc_historical_entry_quality.js
```

The plan, code/input/source-cell hashes and attempt marker are written before
evaluation. Interrupted attempts require audit and cannot silently rerun.
Completed reports are preserved. Outputs live under
`reports/research-campaigns/btc-entry-quality-v1/`.
