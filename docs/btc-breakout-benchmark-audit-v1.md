# BTC 4h Breakout Benchmark Audit V1

Separate descriptive audit authorized November 19, 2026. No strategy candidate
is added, renamed, reset, retuned or promoted. The rejected Plan1 conditional
rolling stage remains skipped. No future observer or trading is enabled.

## Fixed Design Before Evaluation

Use the unchanged `Btc4hPlan1BreakoutControlV1` base-cost saved trades only.
Only read the receipt/hash-verified Plan1 development cell and its exact allowed
spot input: `reports/research-campaigns/btc-fixed-history-v1/4h/input.json`.
Never read combined datasets, reserved history/final blocks or prospective
validation. Signal frequency remains intended/tested 4h, not proven optimality.

Calibration: 2022-01-01 00:00 through 2023-01-01 00:00 UTC, exactly 365 daily
returns. Reconstruct original net strategy equity and BTC closes at UTC midnight.
Set the passive initial capital fraction to min(1, strategy daily return standard
deviation / BTC daily return standard deviation), using sample standard deviations
and only this calibration year. Freeze it thereafter; no parameter alternatives,
rolling selection, optimal allocation, later fitting or annual resets.

Evaluation: 2023-01-01 00:00 UTC to 2025-10-06 00:00 UTC. This is PREVIOUSLY
INSPECTED DEVELOPMENT, not fresh or independent validation. A later descriptive
period does not undo earlier inspection or selection. No pass/fail strategy gate
is added, removed or weakened; the audit cannot qualify either rule.

Passive BTC/cash buys once at the first evaluation bar open and sells at the last
close. Cash earns zero interest. No rebalancing, shorts or leverage. Exposure is
matched only by calibration volatility; subsequent weight and risk drift. Do not
call evaluation-period risk equal or describe all excess return as timing alpha.
Report observed daily volatility and daily-close drawdown for both, plus unmatched
100%-BTC and zero-return cash as labeled context, not strategy competitors in a grid.

Reference costs: global Bybit spot taker fee 0.1% per side, slippage 2 bps per side.
Actual account fees remain unverified. Use the same base costs already present in
the unchanged strategy. Report gross, fees-only and net on each costed quantity
path, not independently resized no-cost portfolios. No perpetual fee substitution.

## Reconstruction And Boundaries

Daily strategy marks use saved quantity, entry fill price and entry fee while
open, and saved realized gross/fees/net when closed. Entries/exits timestamped
exactly at a daily boundary are not included in the preceding closed-bar mark.
Special-case the legacy forced terminal trade: its saved timestamp is the final
4h candle OPEN although its price uses the candle CLOSE. Settle it only at the
actual input end, never earlier. No future exit price enters earlier marks.

Cross-check reconstructed strategy marks against every saved 20:00 UTC equity
observation and terminal equity, allowing at most 0.02 USDT for stored rounding.
Input aggregation and complete 5m coverage must pass the frozen parent checks.

The strategy continues its original positions and cash path without restarting
at the audit boundary. Normalize evaluation contributions by its actual opening
NET equity. A carried position's already-paid entry costs precede the window;
its later exit costs remain inside. Disclose carry count and closed/entered trade
counts. The passive benchmark starts flat and pays both entry and exit costs.
These boundary and path differences limit causal interpretation.

Drawdown here is UTC daily CLOSE only, common to both paths. Do not compare it
as if it were the original strategy's conservative intrabar/adverse drawdown.
No Sharpe significance, bootstrap qualification, independent alpha, return
guarantee or tradability claim is produced from this audit.

## Integrity

`prepare` runs isolated arithmetic/causality fixtures and pins this protocol,
math, runner, tests, parent plan/completion/cell and allowed input before scoring.
`run` verifies all pins, uses an exclusive lock and write-once attempt/result
receipts, and refuses interrupted attempts or modified artifacts. All execution
is local-only with network disabled; no database or collector launch is involved.

```powershell
$env:ZGUA_LOCAL_ONLY='1'
node tests/btc_breakout_benchmark_audit_v1.js
node scripts/btc_breakout_benchmark_audit_v1.js prepare
node scripts/btc_breakout_benchmark_audit_v1.js run
```
