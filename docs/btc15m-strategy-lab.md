# BTCUSDT 15m Price-Action Research

## Purpose and Scope

Five new hypotheses, not a claim that adding indicators guarantees profit. All
searches use BTCUSDT 15m signals and real 5m execution, paper-only. The names state
the intended/tested timeframe, not that it has been proven optimal. Names of old
strategies and saved paper candidates are not rewritten.

## Strategies

| Name | Setup | Main evidence |
| --- | --- | --- |
| Btc15mTrendPullbackV1 | Pullback/reclaim within a rising market | Closed 1h EMA50/100 context, 15m EMA20/50, ADX, efficiency ratio, RSI, candle rejection/engulfing, CMF/OBV/relative volume |
| Btc15mSqueezeExpansionV1 | Expansion after volatility compression | Prior BB/Keltner squeeze, prior 20-bar high breakout, candle body/close location, rising ADX, MACD and relative volume |
| Btc15mLiquiditySweepV1 | Prior low swept and reclaimed in a range | Prior 20-bar low, rejection candle, choppiness, session VWAP location, flow; selective preset also requires confirmed bullish divergence |
| Btc15mDivergenceReversalV1 | Confirmed divergence plus price recovery | Price-pivot regular/hidden bullish divergence confirmed by >=2 of RSI/MACD/CMF/Stoch RSI, EMA9 reclaim, bullish candle, flow and closed-hour context |
| Btc15mRegimeAdaptiveV1 | Choose a setup by observed regime | ADX/efficiency selects trend; choppiness selects range sweep; otherwise confirmed-divergence setup. This is an explicit rule, not a learned perfect classifier. |

Shared exits: conservative ATR protective stop and 2.5R target, break-even/trailing
activation, confirmed bearish divergence, trend/momentum failure, session VWAP
recovery for reversal families, and maximum holding time. Entry reward must exceed
modeled round-trip costs by at least 2x. Protective stops are checked before
targets inside ambiguous 5m bars. Existing strict cash/exposure/solvency checks
remain mandatory for the protocol.

## Added Features

- UTC-session VWAP and volume-weighted deviation (not the legacy cumulative VWAP).
- Completed one-hour context, never unfinished-hour closes.
- Engulfing, hammer/rejection, shooting star, doji, inside/outside shapes,
  normalized candle body and close position. These are explicit research
  definitions, not a claim of exact TA-Lib parity or guaranteed predictive power.
- Twenty-bar efficiency ratio and prior-only range boundaries.
- Strict three-left/three-right pivots. Divergence becomes available only three
  candles AFTER the pivot; it is never backdated. Bearish divergence can exit a
  long; short execution remains disabled for this spot protocol.

## Evaluation

20 predeclared configurations (five families x two stop distances x two setup
profiles). Rolling train/test, independent later validation and one-use reserved
holdout remain unchanged. Previous data may have appeared in earlier research;
future forward observations are required for genuinely new evidence.

Reports include cash/buy-and-hold controls, entry blockers and exit reasons. A
development-only ablation removes candles, volume, hourly context and divergence
one group at a time, using the best development configuration of each family.
These comparisons are descriptive, not permission to retune a consumed holdout.

`fork-development` creates a new code-pinned experiment from a verified parent
whose validation/holdout were never opened. It preserves the parent and records
lineage. It refuses a parent with consumed reserved stages.

```powershell
node cli/research_btc_protocol.js fork-development --parent reports/research-campaigns/btc-spot-v1 --dataset reports/research-campaigns/btc15m-priceaction-v2
& scripts/start-btc15m-research.ps1
```

## Continuous Observation

The hidden watcher starts a fixed forward-observation timestamp, runs development
and ablation once, then observes the SAME frozen twenty hypotheses on newly
closed spot candles every 15 minutes. Existing timestamps/receipts prevent
restarting the experiment from a more favorable date. It does not continually
reoptimize until a holdout happens to pass. Candidate promotion, validation and
holdout remain gated and explicit. A rejected development run does not stop the
collection of genuinely new forward research evidence.

Transient network errors are logged and retried on the next cycle. A code/policy
change invalidates the snapshot instead of silently switching tactics. Preserve
watch logs, the research-observer receipt and all interval ledgers. The observer
models fills from closed candles; it does not claim real exchange executions.

## References

- [TA-Lib candle settings and API](https://ta-lib.org/api/): pattern recognition
  needs explicit body/shadow thresholds; implementation choices matter.
- [Lo, Mamaysky and Wang, Foundations of Technical Analysis](https://www.nber.org/papers/w7613.pdf): systematic pattern definitions and statistical evaluation, not proof that our strategies profit on BTC.
- [Bailey et al., Probability of Backtest Overfitting](https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf): why searching more variants requires stronger controls and independent evidence.
