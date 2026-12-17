# Monthly BTC Benchmark Findings

Completed November 21, 2026, Europe/Ljubljana. Separately registered descriptive
audit, not a new strategy search or independent validation. Original strategy
rules, rejected gates, candidate states and all reserved datasets remain unchanged.

## Results

BTCUSDT spot; unchanged intended/tested 4h breakout. Comparison January 1, 2023
through October 6, 2025 exclusive, UTC. All figures are total period returns,
not annualized. Both passive controls reuse the initial 2.6656% BTC target from
the original 2022-only volatility calibration; no later sizing estimate was fitted.

| Path | Gross | Fees only | Net | Daily-close DD | Daily volatility |
| --- | ---: | ---: | ---: | ---: | ---: |
| Unchanged breakout | 9.879% | 7.736% | 7.308% | 2.514% | 0.1180% |
| Original held BTC/cash | 17.214% | 17.192% | 17.187% | 4.196% | 0.2350% |
| Monthly BTC/cash | 6.523% | 6.507% | 6.504% | 0.833% | 0.0680% |

Global Bybit spot taker fees assumed 0.1% per side; modeled slippage 2 bps per
side, separately deducted in net. Actual account fees remain unverified. Gross
and fees-only attribute each costed quantity path, not independent no-cost
portfolios. The monthly ledger includes 35 executions: 11 buys, 24 sells,
including initial allocation, subsequent actual rebalances and final liquidation.
There are 34 scheduled monthly targets. Breakout has 110 entries and 110 exits;
the original held passive control has one round trip. These counts are not
independent comparable strategy samples or grounds for relaxing old sample gates.

Monthly modeled costs were 1.630 USDT fees and 0.326 USDT slippage on 10,000
initial capital. Exact values and every execution are retained in the result.
Monthly target sizing includes costs and therefore differs slightly from the old
held control's initial allocation-budget convention; its old result is preserved.

## Exposure And Interpretation

Across 1,008 common midnight pretrade samples excluding initial/terminal marks:

| Path | Mean BTC weight | Minimum | Maximum |
| --- | ---: | ---: | ---: |
| Breakout | 2.964% | 0% | 22.170% |
| Original held BTC/cash | 9.178% | 2.674% | 16.938% |
| Monthly BTC/cash | 2.769% | 2.202% | 3.860% |

These are daily snapshots, not exact intraday exposure. Monthly rebalancing
substantially limits the original passive holding's weight drift. Breakout's
mean exposure is similar but its daily volatility is 1.734 times the monthly
control's, with roughly three times its daily-close drawdown. Breakout earns
only 0.804 percentage points more net over this period. That small profit lead
cannot be attributed entirely to timing because realized risks and exposure
paths still differ. No significance or independent alpha has been established.

The honest finding remains **useful timing is unestablished**, not disproved.
Do not scale up risk, refit the target to these later outcomes, optimize rebalance
frequency or revive the rejected rolling stage to manufacture a stronger verdict.
No automatic next test or observer is started by this audit.

## Integrity And Operations

Arithmetic, post-cost buy/sell target sizing, cash caps, fixed schedule, terminal
reconciliation, causal-prefix and missing-input tests passed. Registration pins
all new sources and the complete earlier audit/Plan1/input lineage before this
comparison. Completed artifacts are write-once with receipts and guarded reuse.

Frozen prospective development still ends November 24 UTC. Original validation
stays unscored until December 15 UTC; the separate event-flow validation remains
locked until December 30 at 23:00 UTC. No source, fee, gate or date changed.
Read-only operational checks showed current paper/support health normal and
spot/shadow/event feeds connected. No worker was restarted for this work. The
previously audited November 19 disagreement remains separate and unresolved;
no historical record was replaced or silently excluded.

See `docs/btc-monthly-benchmark-audit-v1.md` and
`reports/research-campaigns/btc-monthly-benchmark-audit-v1/results.json`.
