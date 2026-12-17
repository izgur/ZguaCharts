# BTCUSDT Risk-Relative Room Screen V1

Completed November 3, 2026. Paper-only BTCUSDT spot research, intended
15m/1h/4h signals. No independent validation or trading authorization.

## Fixed Comparison

The previous room/ATR filter admitted every 4h reclaim. This followup tested
one additional, predeclared requirement: net room to the prior 20-bar high,
divided by signal-close distance to the reclaim wick low plus modeled costs,
must be at least 1.5. No threshold sweep was performed. Features use closed
candles only. Entries remain next-open, exits four signal bars later.

All 12 parent panel/cohort results were reproduced exactly before scoring.
Inputs are the same four already inspected 2022-2023 development panels.
Plan/source/input/parent hashes and output receipts are retained under
`reports/research-campaigns/btc-risk-relative-room-v1`.

## Findings

Means in basis points per nonoverlapping unit-cash episode, not account returns.
Assumed global Bybit spot taker fees: 0.1% each side. Slippage: 2 bps each side.
Actual account fees remain unverified. Double costs mean 0.2% and 4 bps per side.

| Signal | Selected N | Gross | Fees Only | Net | Double Costs | Extra-Bar Delay Net |
|---|---:|---:|---:|---:|---:|---:|
| 15m | 565 | 1.4564 | -18.5265 | -22.5183 | -46.4356 | -24.4988 |
| 1h | 211 | -15.7781 | -35.7266 | -39.7115 | -63.5876 | -39.3645 |
| 4h | 60 | 32.3448 | 12.3002 | 8.2960 | -15.6951 | -6.3570 |

The 15m matched incremental interval crosses zero. Only 67/100 1h and
68/100 4h matched draws were valid, below the fixed 80/100 minimum; these
comparisons are unavailable, not passing. The 4h sample is also insufficient.
None passes all sample, stability, doubled-cost and incremental-value gates.
The multiplicity adjustment includes these three and the prior twelve screens,
not the entire lifetime of previous exploratory research.

## Next Decision

Stop this filter branch without another retrospective ratio sweep. Preserve
the active six-cell prospective protocol and its dates. Continue its existing
publication-proven collection and separate coverage/funnel diagnostics;
review the next immutable development snapshot after the next UTC day.
Validation remains locked until December 15 UTC.

Before any future execution claim, separately specify stop-first intrabar/gap
handling, risk sizing and measured quote/depth costs. They were not modeled
here and cannot be assumed to repair negative gross entry performance.
