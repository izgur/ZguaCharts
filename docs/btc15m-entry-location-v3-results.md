# BTCUSDT 15m Entry Location V3 Results

Completed 2026-10-29 23:05 UTC (2026-10-30 local time). Paper-only.

All 24 predeclared evaluations completed: four paired configurations, two
reused development blocks, and three execution conditions. Both original
controls reproduced their frozen base-case trade counts and net PnL.
These blocks are not independent validation; no reserved stage was opened.

## Base-Case Results After Modeled Costs

| Intended 15m tactic | First 120 days | Trades | Later 60 days | Trades |
| --- | ---: | ---: | ---: | ---: |
| Breakout control | -3.89% | 33 | +0.38% | 17 |
| Breakout retest V3 | -2.74% | 30 | -0.65% | 8 |
| Pullback control | -1.12% | 36 | -1.27% | 11 |
| Pullback continuation V3 | -10.33% | 88 | -1.73% | 35 |

Returns use a 10,000 starting account with the frozen position/risk model.
They are not unlevered BTC price returns or realized exchange performance.
Neither new hypothesis passed. Both also had negative net returns in every
doubled-cost and delayed-entry cell. No new forward observation was started.
Existing paper candidates and observers were preserved.

## What We Learned

- More entries alone did not help. The new pullback rule increased base-case
  trade counts from 47 to 123 across the two blocks but worsened performance.
- Retesting reduced first-block breakout losses, but failed to preserve the
  later block's modest control profit and yielded only eight later trades.
- In the breakout control, winners had higher median relative volume than
  losers in both blocks (3.13 vs 2.11, then 4.49 vs 1.97). Winners also had
  greater median extension, so the results do not support assuming that all
  extended entries are bad. These small, retrospective groups are descriptive,
  not grounds to tune a new threshold on the same sample.
- The first-block breakout control had 685 raw patterns, 40 qualified setups,
  seven blocked by an existing position, and 33 fills. Its small trade count
  is principally setup filtering, not a stopped watcher or missed fills.
- There were 329 distinct qualified base-case decision timestamps across
  configurations, not 329 independent trades. Correlated variants are not
  pooled as extra evidence.
- Every scored bar is inventoried, including engine-skipped protective-exit
  bars. Regime and winner/loser feature reports are saved with each result.
- Spot data publication receipts now prove when an aggregate became readable.
  Unknown publication evidence and conflicting minutes are excluded; observed
  quotes are not treated as guaranteed fills or retroactively joined to 2025.

## Decision

Archive these two entry hypotheses as rejected exploratory tests. Continue
the existing bounded data collection and unchanged observers. Before another
experiment, use the saved loss/regime/feature attribution to specify a genuinely
different causal hypothesis and a fixed small comparison; do not reopen the
holdout or repeatedly tune these rejected rules on the same blocks.

Detailed immutable results: `reports/research-campaigns/btc15m-entry-location-v3/`.
Read-only status: `node scripts/research_status.js`.
