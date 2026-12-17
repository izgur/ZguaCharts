# BTC 4h Breakout Benchmark Findings

Completed November 19, 2026, as a separate descriptive audit. No strategy was
rerun, retuned, qualified or promoted. Original Plan1 gates remain failed and its
conditional rolling stage remains skipped. Reserved datasets were not accessed.

## Fixed Comparison

2022 supplied exactly 365 prior UTC daily returns for allocation sizing. Its
strategy/BTC sample-volatility ratio fixed the initial BTC allocation at 2.6656%
of capital, capped at 100%; remaining capital stayed in non-interest-bearing cash.
The benchmark then held that quantity without rebalancing. It used no leverage.

Comparison period: January 1, 2023 through October 6, 2025 exclusive, UTC.
These dates cover previously inspected DEVELOPMENT, not independent validation.
Figures are total contributions/returns over this period, not annualized.

| Path | N | Gross | After fees | Net | Daily-close drawdown |
| --- | ---: | ---: | ---: | ---: | ---: |
| Unchanged BTCUSDT 4h breakout | 110 closed trades | 9.879% | 7.736% | 7.308% | 2.514% |
| Training-volatility-sized BTC/cash | 1 round trip | 17.214% | 17.192% | 17.187% | 4.196% |

Assumed global Bybit spot taker fee: 0.1% per side. Modeled slippage: 2 bps per
side, deducted separately in net. Actual account fees remain unverified. Gross
and fees-only use each costed quantity path, not independent no-cost portfolios.
The strategy had 110 entries and exits and zero carried positions at this
comparison boundary. Reporting normalization did not reset its saved cash path.

## Interpretation

The passive benchmark earned more, but its daily return volatility was 0.2350%
versus the strategy's 0.1180%. The benchmark's BTC allocation drifted as BTC rose:
matching calibration volatility did NOT match risk during comparison. Its higher
profit is therefore not a controlled demonstration that timing has no value.
Conversely, lower strategy drawdown does not demonstrate useful timing; smaller
or different exposure can also lower risk. This audit does not establish timing
alpha, statistical significance, independent validation or tradability.

The honest conclusion is **useful timing remains unestablished**. Do not increase
strategy risk to match the observed benchmark profit, adjust the allocation using
these later results, or use this audit to reopen rejected tactic optimization.
Any further diagnostic requires a separately fixed design rather than modifying
this completed comparison after seeing its result.

## Verification

Reconstructed daily strategy marks agreed with saved equity within the registered
0.02 USDT rounding tolerance, including the special legacy forced-terminal timing.
Arithmetic and causal-boundary fixtures passed. Repeat prepare/run commands
verified sources, input, parent artifacts and result/completion receipts, preserving
the completed result without rescoring. No collector or candidate was restarted.

See `docs/btc-breakout-benchmark-audit-v1.md` for the frozen protocol and
`reports/research-campaigns/btc-breakout-benchmark-audit-v1/results.json` for full
calibration values, common daily marks, year contributions and limitations.
