# V4 Decision And Results

Completed 2026-10-30. BTCUSDT spot, paper-only; all 54 cells completed.
Both 120/60-day blocks are reused development, not independent validation.
Returns below include modeled fees and slippage on the frozen 10,000 account.

| Intended timeframe and hypothesis | First 120 days | Trades | Later 60 days | Trades |
| --- | ---: | ---: | ---: | ---: |
| 15m strong-volume continuation | -3.08% | 39 | +0.31% | 22 |
| 15m failed-breakdown reclaim | -5.21% | 66 | -1.67% | 20 |
| 1h strong-volume continuation | +0.17% | 14 | -0.07% | 3 |
| 1h failed-breakdown reclaim | -0.49% | 17 | -0.39% | 5 |
| 4h strong-volume continuation | -0.08% | 6 | -0.27% | 1 |
| 4h failed-breakdown reclaim | +0.61% | 2 | -0.45% | 2 |

None passed every predeclared block/cost/delay condition. The positive cells
do not establish an edge; 1h/4h sample counts are especially insufficient.
The fixed controls reproduced their direct frozen-engine trades exactly.

## Economics Diagnosis

The V3 audit identifies both weak gross prediction and cost drag. For example,
the first-block 15m breakout control lost 109.58 before 279.91 in costs, ending
at -389.49. Fees alone therefore cannot explain its failure. The first-block
pullback control made 177.59 gross but paid 289.87 in costs, ending at -112.28.
The broad pullback V3 lost before costs as well as trading more often.

PnL grouped by exit reason is attribution, not proof that removing that exit
would help; changing exits alters subsequent positions and risk. This study
therefore retained exits and tested the alternative entries directly rather
than assuming that historical winning trades could be captured perfectly.

## Decision

Reject these fixed entry variants for advancement; do not tune thresholds on
the same two blocks until a positive cell appears. No reserved holdout or new
forward strategy observation was started. The existing frozen observers and
paper candidates remain unchanged. Independent data collection continues.

The next justified research decision needs a genuinely different causal
hypothesis or evidence that a feasible execution model changes the economics.
Do not assume maker fills, lower fees or retrospective ideal exits. A future
candidate must first pass a declared development screen, then a separately
frozen fresh-data assessment with adequate trades before final holdout review.

Raw cells, plan and receipts: `reports/research-campaigns/btc-entry-comparison-v4/`.
Economic attribution: `reports/research-campaigns/btc-entry-economics-20261030.json`.
