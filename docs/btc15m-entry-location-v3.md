# BTCUSDT 15m Entry Location V3

This is a paper-only, long-only spot research experiment, not a trading bot or
an assertion of profitability. Intended timeframe: 15m signals, actual Bybit spot
5m execution. Existing candidates and research engines remain untouched.

## Frozen design

`scripts/btc15m_entry_lab.js` creates a new experiment directory at
`reports/research-campaigns/btc15m-entry-location-v3`. Before reading historical
outcomes it records the plan, original input/control-report hashes, runner/rule
hashes, cloned engine hash, four configurations and a prospective forward start.

The cloned engine is verified against the completed exit-lab receipt. It is not
patched. New entry rules use the existing custom-entry interface, while retaining
each control's original execution-family alias to keep exits identical.

| Configuration | Question |
|---|---|
| Original selective squeeze, ATR 3 | Unchanged breakout control |
| Btc15mBreakoutRetestV3 | Can a retest of a fresh squeeze breakout avoid chasing its expansion candle? |
| Original selective trend pullback, ATR 3 | Unchanged pullback control |
| Btc15mPullbackContinuationV3 | Can a price-first reclaim with bounded extension improve location without requiring all the old synchronous filters? |

Retest: find the most recent new breakout within four completed signal bars,
with prior squeeze and breakout-volume conditions. The retest must reclaim the
old level with a bullish candle, stay within 0.25 ATR for the touch and no more
than 0.75 ATR beyond the level at the close. Bearish closed-hour context blocks it.

Pullback: retain bullish closed-hour context and EMA20/50 alignment. A four-bar
EMA20 pullback must be followed by a bullish close above the preceding high;
range is limited to 1.5 ATR, extension to 1 ATR and volume to at least 0.8 of its
existing average. These are fixed hypotheses, not optimized thresholds.

Both enter at the next actual execution open. Stops, exits, 0.25% initial risk,
one long position, maximum 100% cash exposure, 0.1% fee and 0.02% slippage per side
match the paired controls. No shorting, leverage, account API or order path exists.

## Historical screen

Exactly four configurations, two chronological development blocks (120 days,
then 60 days), three predeclared execution conditions: ordinary costs, double
costs, and a complete signal-bar entry delay. This is 24 period evaluations,
not 24 independent strategies. Dates end exclusively at 2025-10-06 UTC.

All these dates have already been inspected in earlier work. They are reused
development evidence, never called independent validation or a final holdout.
Ordinary-cost controls must reproduce the original trade counts and net PnL.
Cash/fee reconciliation, complete 5m coverage and fill chronology are enforced.

The minimum exploratory screen requires positive net PnL, at least 30 trades,
PF at least 1.2 and drawdown at most 15% in every declared cell. A positive all-win
sample has an explicit unbounded-PF flag; no-trade samples do not pass. Passing
is still not the full original research protocol, independent evidence or approval
for reserved evaluation. Existing validation and holdout stages are not executed.

## Audits and reporting

- Independent flat-state opportunity inventory covers EVERY scored signal bar
  using the exact engine feature frame, including protective-exit bars skipped
  by the portfolio engine. Actual entry checks and skipped bars are separate.
- Funnels separate broad geometric opportunities, fully qualified setups,
  position/cooldown blocks, accepted flat-state entries, fills and exits. A
  qualified signal that was not executed is not automatically a rejected entry.
- Unique decision timestamps are reported across configurations, without adding
  correlated variants' trade counts. Stress cells are not extra market samples.
- Bullish/bearish/ranging labels use only closed context known at entry. Regime
  statistics are descriptive; no profitable subgroup is automatically selected.
- Winner/loser comparisons use entry-time extension, volatility, volume and
  confirmed nearby resistance. Subsequent breakout failures are explicitly
  retrospective outcome labels, never decision inputs.

## Execution quality

`scripts/btc_spot_execution_quality.js` separately reads bounded public spot
aggregates. Partial, invalid or conflicting minute observations are excluded.
No interpolation, venue substitution, guaranteed limit fill or queue priority
is assumed. Current spot observations are NOT attached to 2025 historical trades.

The collector writes `availability-YYYY-MM-DD.jsonl` receipts only AFTER each
aggregate append completes. Each receipt contains its aggregate's exact SHA-256
hash and measured publication time. Old observations without receipts remain
unknown; file modification times and last-trade times are not substitutes.

Forward quality joins use one completed minute with one minute of explicit lag,
maximum age 180 seconds, and publication strictly before the ORIGINAL decision
timestamp. This respects the collector's roughly 15-second-plus flush delay.
The 24 bps cost hurdle is the existing modeled round-trip fee/slippage assumption,
not a statement of the user's actual exchange fee tier. Flow remains diagnostic,
not a new tuned entry filter or a historical fill-probability estimate.

## Bounded continuation

If no new hypothesis clears the exploratory screen, `--watch` records
`forwardSkipped: true` and exits. We do not automatically spend another fourteen
days observing newly rejected candidates merely to show a running process.

If at least one new hypothesis clears it, all four fixed configurations enter
an explicitly UNVALIDATED forward observation lasting fourteen calendar days.
It is not the formal 84-day qualified-paper stage and cannot promote a strategy.
Thirty unique entry times are only a review-sample target, not pooled proof.
At the endpoint the worker stops and requests review, including insufficient
samples if appropriate. No automatic extension, retuning or reserved evaluation.

The same identity-checking spot launcher keeps public collection available only
within this observation horizon, reusing a running collector and renewing it
only after it ends. No existing collector deadline is silently lengthened.
Network failures before a forward start marker retry on the next interval;
integrity failures or interrupted marked evaluations require an explicit audit.

The forward ledger contains compact summaries, not repeated full cumulative
opportunity arrays. Detailed current observations are atomically replaced in
`forward-latest.json`; each ledger record retains its content hash.

## Commands

```powershell
node tests/btc15m_entry_rules.js
node tests/btc15m_entry_lab.js
node tests/spot_flow_publication.js
node tests/btc_spot_execution_quality.js
node tests/research_status.js
scripts/start-btc15m-entry-lab.ps1
node scripts/research_status.js
node scripts/research_status.js --details
node scripts/research_status.js --json
```

The launcher checks saved PID, executable and start time under a mutex, and
starts one hidden worker. Read `status.json` and its log on failure; never delete
start receipts, reset old candidates or recreate a consumed reserved stage.
