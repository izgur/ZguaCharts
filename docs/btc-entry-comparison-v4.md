# BTC Entry Comparison V4

BTCUSDT spot only. Paper-only. Intended signal timeframes: 15m, 1h, 4h.

## Predeclared Design

Two new entry hypotheses, each compared to one existing frozen control per
timeframe. All three use exactly the same exit rules, ATR risk settings and
cost assumptions within a timeframe. The existing control is selective ATR3
squeeze for 15m/1h and selective ATR3 baseline trend for 4h, because the frozen
4h engine does not have the revised squeeze family. Internal strategy aliases
preserve those exit families; displayed tactic names include the signal frame.

- Volume continuation: fresh 20-bar high close, bullish completed higher-frame
  context, EMA20 above EMA50, volume at least twice its 20-bar average, bullish
  body at least half the range, close in the top fifth. No retest or arbitrary
  maximum extension filter.
- Failed-breakdown reclaim: wick below the prior 20-bar low, bullish close back
  above it and above the previous close; completed context bullish or ranging;
  volume at least 1.5 times its average, close in top quarter; sweep no deeper
  than one signal ATR. This is a long reclaim of downside failure, not a short
  sale or a label requiring future candles.

These thresholds are fixed hypotheses, not fitted optima or calibrated signal
probabilities. Higher-frame context is last complete 1h/4h/1d respectively.
The minimum modeled reward/cost hurdle remains active.

Both historical blocks are reused development: 120 days followed by 60 days,
ending exclusively 2025-10-06 UTC. Execution is real 5m, entries next signal open.
Normal fees are 0.1% plus 0.02% slippage per side. Stress conditions double both
costs or delay entry one whole signal bar. Position risk is 0.25% of cash equity,
cash exposure capped at 100%; no leverage or live orders.

There are 54 cells: 3 entry rules x 3 signal frames x 2 blocks x 3 conditions.
Each signal frame is reported separately. Minimum trades in *each* block and
condition are 30/20/10 for 15m/1h/4h, with positive net, PF >=1.2 and DD <=15%.
Passing all six cells only earns a separate fresh-data protocol review, never
promotion. A short sparse 4h sample is not claimed to establish a robust edge.

## Integrity And Interpretation

Source engine receipts and shared 5m input receipts are checked. Engines are
copied into the new experiment; source files and new plan are hashed. The
custom-entry control must exactly reproduce the direct frozen-engine trades.
Every scored signal bar is inventoried independently of portfolio occupancy.
Fees, slippage, gross/net PnL, regimes, exit reasons, timing and cash reconcile.
Unique decision timestamps are counted by timeframe, not pooled as independent
trades. Forced endpoint closes are marked. Interrupted runs require audit;
existing cells and reports are not overwritten or automatically retried.

No reserved validation or final holdout is opened. No new observation worker
starts merely because a historical cell is positive. A qualifying hypothesis
requires a separately frozen fresh-data protocol and sufficient sample size;
all tested hypotheses must be counted when interpreting subsequent selection.

The economics audit reads executed V3 trades without rerunning or replacing
them and separates negative gross edge from positive gross erased by costs.
It does not assume fee discounts, ideal intrabar exits or guaranteed fills.

Commands:

```powershell
node scripts/btc_entry_economics.js
node scripts/btc_entry_comparison_v4.js
powershell -NoProfile -File scripts/start-btc-spot-supervisor.ps1
```

The bounded seven-day public spot supervisor reuses the identity-checking
launcher, lets the existing collector finish, and starts its replacement only
after it exits. It does not extend an active collector or stop unrelated work.
