# Plan1 4h Development Economics

Separate descriptive review of the completed BTCUSDT spot Plan1 batch. No strategy
rules, thresholds, costs, gates or frozen sources changed. No new market outcomes,
reserved history, validation or final holdouts were read.

## Findings

| Existing tactic | Trades | Gross | Fees only | Net | Time in position | Capital-time proxy | Net bps / entry turnover |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Breakout 4h control | 142 | 8.24% | 5.71% | 5.20% | 33.74% | 2.74% | 41.30 |
| Compression breakout 4h | 103 | 3.10% | 1.09% | 0.68% | 20.97% | 1.91% | 6.80 |
| Momentum 7d, 4h signals | 254 | 11.46% | 7.15% | 6.29% | 62.86% | 4.97% | 29.26 |
| Momentum 28d, 4h signals | 239 | 12.42% | 8.41% | 7.60% | 58.66% | 4.64% | 38.03 |
| Momentum 84d, 4h signals | 232 | 9.29% | 5.42% | 4.64% | 57.70% | 4.44% | 24.04 |
| Trend 4h control | 154 | 2.79% | -0.13% | -0.72% | 20.96% | 1.75% | -4.91 |

Returns are total contributions relative to initial capital, not annualized.
Assumed global Bybit spot taker fee: 0.1% per side. Modeled slippage: 2 bps per
side, deducted separately in net. Actual account fees remain unverified. Gross
and fees-only use the same saved, costed sizing path, not independent backtests.

Capital-time proxy means entry notional held constant during the saved holding
interval, time-weighted and divided by initial capital. It is not marked-to-market
exposure, current-equity utilization, a risk-matched benchmark or permission to
increase sizing. Time in position uses the development interval without warmup.

Momentum28d has more total profit but lower turnover-weighted net economics than
breakout. Its higher participation is consistent with the total-return lead;
these descriptive comparisons do not establish causation or statistical superiority.
Its modeled costs consume 38.76% of gross profit versus 36.83% for breakout.

Momentum28d's 50 take-profit exits contribute +30.91% net while 99 stop exits
contribute -17.48% and 71 Donchian exits -8.77%. These are selected exit buckets,
not independent cohorts: removing an exit rule would change the whole subsequent
position path. They do not justify optimizing exits or deleting losing trades.

## Decision

All original qualification gates remain failed. The conditional rolling stage
stays skipped. Do not expand the parameter grid, increase risk, optimize exits or
promote momentum28d based on these results.

A useful subsequent research question is whether simpler BTC/cash position
lifecycle rules preserve momentum exposure without repeated stop/re-entry costs.
That would require a separate, bounded, versioned protocol and execution audit,
with controls and selection-aware inference registered before running. This
report does not launch or authorize that campaign and does not provide fresh
independent validation from already-inspected development history.

## Reproduce

Set `ZGUA_LOCAL_ONLY=1`, then run:

```powershell
node tests/btc_plan1_economics_v1.js
node scripts/report_btc_plan1_economics_v1.js
```

The runner verifies original source pins, completion files, ledger-linked cells
and receipts. Its own write-once result and SHA-256 receipt are saved as
`reports/research-campaigns/btc-plan1-4h-v1/development-economics-v1.json`.
Re-running preserves the completed report; changed identities fail closed.
