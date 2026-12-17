# Legacy Return And BTC Breakout Audit

Completed November 19, 2026, Europe/Ljubljana. Paper-only. No optimizer, orders,
candidate resets, Neon, source-pinned research edits or reserved holdout access.
The XRP/BNB scope exception covers only the three explicitly requested archived
configurations, not new multi-symbol strategy discovery.

Artifacts: `reports/research-campaigns/legacy-and-breakout-audit-20261118-v1/`.
The directory date reflects the November 18 UTC session. Reports and inputs have
exclusive writes and SHA-256 receipts. `runner-source.js.txt` preserves the exact
runner matching both stage attempt receipts. Interrupted stages require audit,
not marker deletion or rerunning into the same output directory.

## What Reproduced

All three archived rows and their settings were checked. Two fixed-parameter
forensic replays ran with current cached candles and the current legacy engine.
No historical optimization or parameter selection was repeated.

| Intended 15m tactic | Archived reported return | New gross | Fees only | Net | Trades |
|---|---:|---:|---:|---:|---:|
| XRP RelativeStrengthV2 | +312.73% | unavailable | unavailable | unavailable | not run |
| XRP SimpleAtrTrendV2 | +338.98% | +1064.17% | +532.37% | +338.98% | 499 |
| BNB VwapReversion15mV1 | +188.14% | +414.04% | +239.54% | +176.08% | 162 |

The XRP Simple ATR headline and trade count reproduce to rounding. It is wrong
to say that headline never existed or cannot be generated. That does not make
the model economically valid. Its archived risk fraction is 0.05, compared with
0.0025 in the corrected BTC spot study. No cash exposure cap is enforced in these
legacy replays; the maximum position notional reaches 100,000 on initial equity
10,000. This ratio to initial equity is not measured contemporaneous leverage.

These are legacy linear-style assumptions, NOT validated spot/perpetual results.
Assumed taker fee is 0.055% per side and slippage 2 bps per side; funding, margin,
liquidation and actual account fees are unverified/unmodeled. Gross/fees-only
figures attribute costs on the costed run's position path, rather than rerunning
an independently resized zero-cost account. Original reported gross is unknown.

Only 82 of the XRP replay's 499 entry timestamps and 1 of BNB's 162 entry
timestamps coincide with available real 5m execution candles. An available
endpoint does not prove complete intratrade coverage. The legacy engine can
disable signal-bar stops when any lower-timeframe series is present, even
outside that series' coverage. Most of these trades therefore cannot be treated
as properly covered 5m executions. BNB's short-only setup additionally lacks a
complete derivative execution/funding/margin model.

The original reports do not link immutable original candles/engine snapshots.
Current caches cover neither full requested 730-day signal nor execution windows.
Requested boundaries are estimated from archived job start times, not asserted
original scored boundaries. Exact reproduction and a corrected full-window
assessment remain unavailable for all three. Missing evidence must not be
silently replaced with shorter windows or synthetic candles.

Relative Strength also requires its missing original BTC benchmark. Reserved BTC
periods were not opened to manufacture a replacement. This case is explicitly
blocked, not a zero-return, failed-signal or completed corrected backtest.

## BTC 4h Investigation

Inputs, frozen engine, hypotheses and old report receipts were checked. All three
base-case continuous results reproduced. Only the existing development interval
January 1, 2022 to October 6, 2025 exclusive was evaluated, with original warmup.
Real 5m execution, closed-bar/next-open signals, one long spot position, 0.25%
initial stop-risk and at most 100% cash exposure were retained.

| Intended 4h tactic / condition | Trades | Gross | Fees only | Net |
|---|---:|---:|---:|---:|
| Simple breakout / normal | 142 | +8.24% | +5.71% | +5.20% |
| Simple breakout / doubled costs | 142 | +7.77% | +2.80% | +1.80% |
| Simple breakout / one-bar delay | 141 | +6.40% | +3.90% | +3.41% |
| Simple trend / normal | 154 | +2.79% | -0.13% | -0.72% |
| Adaptive V2 2.2:2 baseline / normal | 23 | +0.90% | +0.46% | +0.37% |

Assumed Bybit spot taker fees are 0.1% per side and slippage 2 bps per side.
Doubled costs mean 0.2% and 4 bps per side. Actual fees are not verified.
These are total simulated account returns, not annualized returns or equal-
exposure comparisons. The gross attribution caveat above also applies here.

### Why The Breakout Looks Better

- It participates more broadly: 142 trades and about 32.1% bar exposure versus
  23 trades and 3.35% for the fixed adaptive control. Equal per-trade risk is not
  equal aggregate exposure. More participation alone is not proof of better
  prediction: simple trend has 154 trades but loses after costs.
- Breakout exit-year net contributions are -1.96% (2022), +3.12% (2023), +2.53%
  (2024) and +1.52% (partial 2025), each relative to initial account equity.
  This is broader than a single profitable year, but not uniformly profitable.
- Thirty-three target exits contribute about 2,008 currency net; trailing stops
  contribute about -1,454. These are exit attribution, not evidence that removing
  stops or adding ideal profit-taking would improve a rerun.
- Removing the five largest winning PnLs arithmetically leaves +2.05% at normal
  costs, but -1.20% at doubled costs. It is not a rerun with those entries absent.
- The same normal-cost breakout produces +4.90% when summing fixed-capital
  90-day window runs versus +5.20% continuously. Its positive result is not
  solely an artificial window-reset benefit.

Family comparisons do not isolate the causal effect of one filter: entries,
exits and exposure differ. No filter ablation or new threshold sweep was run.

### Decision

The breakout is a stronger historical research lead than the selected adaptive
control, NOT a qualified strategy. Its original development bootstrap lower
bound remains negative (about -1.93%); no independent validation was scored.
Do not promote it, weaken its gate, infer maker fills or modify the active
prospective experiments. Recovering the original legacy data/provenance is
required before claiming exact corrected replays of the three old headlines.

The new result's `drawdownPct` is the frozen engine close-curve statistic, not
the original study's combined close/risk-curve gate metric. The original risk
gate remains authoritative and was not overwritten.

## Verification

- `node tests/recheck_legacy_and_breakout_v1.js` passed isolated coverage,
  duplicates, accounting, grouping and concentration fixtures.
- `node tests/btc_fixed_study.js` passed existing fixed-rule, next-open,
  execution, cost/accounting and unchanged-source fixtures.
- Twenty generated input/result receipts and the runner source pin checked.
- Frozen 4h engine/input hypotheses reverified after evaluation.
- Two forensic replays and nine BTC continuous scenario replays completed.
  The third legacy case is blocked explicitly; all exact corrected 730-day
  claims are unavailable. No missing result is represented as zero.
