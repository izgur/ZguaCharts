# BTC Opportunity Panel Results

Completed 2026-10-30. Historical BTCUSDT spot only; no new live strategy trial.

## What Was Run

54 declared opportunity models: momentum/reversal, bullish/ranging/bearish
causal contexts, three holding periods and separate 15m/1h/4h signal frames.
Each was evaluated over four nonoverlapping half-years from 2022-01-01 to
2024-01-01: 216 discovery cells. All normal/double-cost means, delayed-entry
diagnostics, sample sizes, weekly uncertainty and matched random expectations
are retained. Correlated models are not pooled as extra independent trades.

Seven panels were predeclared, but the later 2024-H1/2024-H2/2025-H1 confirmation
stage was conditional. No model passed discovery, so those later panels were
not scored in this study. Nine-neighbor tuning, actual exit comparisons and
fresh validation were also correctly skipped. Their implementations/tests are
available; no unrun stage is presented as a successful test.

## Findings

- All 54 models failed the positive doubled-cost lower-bound screen.
- 51 failed profitability consistency across the four panels.
- 52 lacked a positive adjusted lower bound over the matched random expectation.
- 14 had insufficient discovery samples. These reasons overlap.

Example: bullish-context 15m momentum held for four signal bars (one hour)
produced 2,640 nonoverlapping episodes. Its per-episode mean returns were:

| Panel | Episodes | Gross | After normal costs |
| --- | ---: | ---: | ---: |
| 2022-H1 | 587 | -4.02 bps | -27.98 bps |
| 2022-H2 | 578 | +0.99 bps | -22.98 bps |
| 2023-H1 | 756 | +6.92 bps | -17.06 bps |
| 2023-H2 | 719 | +1.22 bps | -22.75 bps |

These are unit-cash fixed-horizon diagnostics, not risk-sized account returns.
One basis point is 0.01%. The small gross tendency does not cover approximately
24 bps modeled round-trip costs. A large sample therefore does not fix weak
economics or justify inventing ideal profit-taking prices.

A 4h reversal case in bearish context showed excess over its weak random
benchmark but still failed absolute profitability/stability. Beating random
entries is not enough if the strategy itself loses money.

## Decision And Limits

No candidate advanced. Existing saved candidates, frozen engines, live public
collectors and paper observers were not changed. Reserved validation/final
holdout was not accessed. All panels have earlier research exposure, so even
a positive discovery would not establish fresh independent validation.

This rejects these simple price-move opportunity definitions under the stated
cost model, not every possible BTC strategy. Do not lower thresholds after
seeing failures or pretend that untested maker fills remove costs. The next
research change needs a different justified source of predictive information
or separately verified executable economics, rather than more tuning here.

Artifacts: `reports/research-campaigns/btc-opportunity-panels-v1/` contains the
frozen plan, discovery gates/cells, explicit skipped conditional stages,
blocked fresh-assessment proposal and final report.
