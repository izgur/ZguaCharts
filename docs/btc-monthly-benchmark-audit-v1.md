# BTC 4h Monthly Benchmark Audit V1

Separate descriptive follow-up, authorized November 21, 2026. No strategy search,
promotion, gate change, candidate reset, collector restart or reserved-data access.
The rejected Plan1 rolling stage remains skipped. Existing frozen prospective
protocols and their November 24 development boundaries remain unchanged.

## Fixed Design

Reuse the completed breakout benchmark audit's exact 2022 calibration allocation,
comparison dates, saved unchanged breakout marks and explicitly allowed BTC spot
input. No new calibration window or allocation is estimated. Evaluation remains
2023-01-01 through 2025-10-06 exclusive, UTC: previously inspected DEVELOPMENT,
not unseen validation. Four-hour is the intended/tested breakout signal cadence;
monthly refers only to this passive control's fixed allocation schedule.

At each calendar month's first 4h open, rebalance BTC market value to the frozen
percentage of AFTER-COST equity. Solve the buy/sell quantity including 0.1% assumed
Bybit global spot taker fee and 2 bps slippage per side. Initial buy, every actual
rebalance and terminal liquidation incur their respective costs. No tolerance
band, alternate frequency, shorts, leverage, interest or risk fitting is tested.
Tiny floating-point dust below 1e-12 BTC is not a trade. Account fees are unverified.
The after-cost target differs slightly from the previous passive control's
initial allocation budget convention; disclose this, do not rewrite its result.

Midnight daily marks precede that month's open rebalance. Its first open may gap
from the preceding close; use that actual allowed open, not a prior close as a
fictional fill. Rebalance quantity is an idealized fill-price-based calculation,
not evidence of order-book capacity, actual fills or executable exact weighting.
Liquidate once at the final allowed close, without an extra endpoint rebalance.

Compare unchanged breakout, original buy-and-hold BTC/cash and monthly BTC/cash
on the same daily marks. Report gross, assumed fees-only, modeled net, daily-close
drawdown, daily volatility, execution counts and daily sampled capital exposure.
Gross/fees-only attribute the same costed quantity path, NOT separately resized
frictionless portfolios. Strategy gross/net use the original reporting baseline.
Reconstructed strategy exposure uses rounded saved entry quantities, and midnight
pretrade samples omit intraday changes; it is not exact time-weighted exposure.

Rebalancing reduces long-term weight drift but does not guarantee equal realized
risk. Calibration volatility, comparison volatility and capital usage differ.
Return differences cannot alone establish timing alpha or statistical significance.
No strategy gate, sample requirement or independent-validation claim is introduced.

## Integrity And Operations

Before evaluating, pin this protocol, runner, math, tests, inherited dependencies,
the original audit plan/completion/results and allowed input hash. Verify the
original Plan1 source/input/cell lineage via its completed audit's preserved run.
Fixtures cover independent buy/sell post-cost equations, cash limits, exact month
schedule, terminal accounting, future-prefix causality and missing bars.
Use an exclusive lock, exclusive preparation/evaluation attempt markers and
write-once reports/receipts. Interrupted attempts require audit, never silent reset.
Execution is local-only and network-disabled. No database or live orders.

```powershell
$env:ZGUA_LOCAL_ONLY='1'
node tests/btc_monthly_benchmark_audit_v1.js
node scripts/btc_monthly_benchmark_audit_v1.js prepare
node scripts/btc_monthly_benchmark_audit_v1.js run
```
