# BTC Exit Lab V1

This is a controlled, paper-only BTCUSDT spot development experiment. It does
not assume a particular return target, add Fibonacci because it was mentioned,
or optimize a large indicator grid.

## Fixed Questions

- 15m: four existing selective entry configurations (trend/squeeze, ATR 2.2/3)
  over the final 180 development days before 2025-10-06 UTC. First 120 days and
  later 60 days are reported separately. This is a six-month screen, not proof.
- 1h: one existing squeeze entry, ATR 3 and original 8-bar recency, over two
  development years, split into earlier/later years.
- For each, compare original exit, trailing only, 25% out at 1R and another 25%
  at 2R, 50% out at 1R, and a two-close 5m momentum profit exit.
- The four experimental exits share the same 1.5 ATR trail after a 1R favorable
  closed-candle move, so partial variants can be compared directly with trailing
  only. Original trailing settings are a separate reference, not conflated with
  the incremental benefit of partial profit-taking.
- 4h: freeze the simple breakout baseline and compare ordinary costs, double
  costs and a one-signal-bar entry delay over 2022 through the original
  development cutoff. First/later periods and removal of the five largest
  winning trades are reported without retuning.

28 jobs / 56 period evaluations. Costs remain 0.1% fee and 0.02% slippage per
side, except the predeclared double-cost stress; risk remains 0.25%, one long
spot position, at most 100% cash exposure. All execution candles are real 5m.

## Execution Safeguards

The lab copies engines into a new directory. Active engines, paper candidates,
previous results, reserved validation and final holdout are unchanged.

An existing experimental momentum exit filled on the same execution candle's
close. In this isolated engine it schedules a market exit at the next 5m open,
including adverse slippage. Trail updates are available only to later candles.
Existing protective stops precede targets on ambiguous candles. If partial and
final targets are both crossed on one bar without the stop being crossed, the
predeclared partial targets are accounted before liquidating the remainder.
There is no assumption about free fills at a detected future peak.

Tests cover partial fractions, idempotence, fees/cash reconciliation, signal
chronology, next-open gap prices, target ordering and stop precedence. Every
historical trial also checks cash/PnL/cost reconciliation. Input and engine
hashes are checked against a write-once plan before evaluation.

## Interpretation

These dates overlap previously inspected development data. The later block is
not an independent validation or final holdout. Positive results would justify
further testing, not live deployment. Changing exits changes position duration
and therefore which later entries can be taken; report trade frequency and net
expectancy as well as total return. Close-based giveback is not an intrabar
maximum and is unavailable on baseline trades without excursion tracking.

Actual 1m/3m exit work is deferred until we have a justified hypothesis and
verified same-market lower-timeframe coverage. No interpolation from 5m candles.

```powershell
node tests/btc_exit_lab.js
powershell -NoProfile -File scripts/start-btc-exit-lab.ps1
```

Results: `reports/research-campaigns/btc-exit-lab-v1/report.json`.
Progress: `status.json`; frozen configurations: `plan.json`. The hidden worker
exits when complete. Existing forward observers continue independently.
