# BTC 4h Trade Failure Audit V1

Authorized November24, 2026. A read-only audit of the saved Plan1 breakout and
28-day momentum BASE trades. This extends, rather than replaces, the existing
development economics report. No strategy parameter, gate or candidate changes.

Run with ZGUA_LOCAL_ONLY=1:

```powershell
node tests/btc_4h_trade_diagnostics_v1.js
node scripts/audit_btc_4h_trade_failures_v1.js
```

The runner verifies parent plan, sources, engine, completion, cell receipts and
historical input hashes; validates continuous 5m coverage and 4h aggregation.
Only the approved Jan2022-Oct2025 development input is loaded. No journals,
combined datasets, reserved historical/final blocks or prospective outcomes.
Network access is disabled. All outputs are separate and immutable, under
reports/research-campaigns/btc-4h-trade-failure-audit-v1. Completed runs verify and
preserve their outputs. Interrupted attempts require audit, never automatic reset.

Breakdowns: exit UTC year, past-only entry regime (EMA200 and 168-bar return),
holding duration, exit category, turnover, cost drag and largest-winner removal.
These are diagnostics, not new entry filters. Gross/fees-only/net use each saved
costed sizing path and 10,000 initial capital. They are not independently resized
portfolios. Spot reference costs remain 0.1% fees per side and 2bps slippage per
side; actual account fees remain unverified. Gross alone cannot qualify.

Per-trade checks reconstruct gross, fees and slippage from rounded sizes/prices,
using one-cent tolerance, verify saved cost identity within 0.00012 currency,
and check next-open entry, execution timestamps and stop/target gap fill rules.
Initial protective-stop exits are separated from activated trailing/breakeven
stops, even when the original engine labels all of them ATR trailing stop.

Excursions use only complete 5m bars from entry time inclusive to exit time
exclusive. Excluding the exit candle avoids claiming its later high was
reachable before exit, but understates possible excursion. High/low ordering,
real execution, queue position and achievable exits remain unknown. A touched
24/48bps high is NOT a demonstrated profitable exit. The 24/48bps figures are
approximate cost-scale diagnostics, never tuned strategy thresholds.

The conditional candidate stage is not triggered by a losing stop bucket,
hindsight favorable excursion, positive average, or regime breakdown. Those do
not establish the benefit of changing an exit. No new market backtests are
registered by this audit. If a mechanism is justified later, register at most
one named BTC4h candidate versus an unchanged control BEFORE scoring, retain
existing costs/sample/stress/uncertainty gates, and disclose reused history.
Fresh confirmation must be genuinely future; no existing reserved validation
can be repurposed. No collection extension beyond Dec30 23UTC is implied.

The historical engine anchors its target to the adjusted entry price. Synthetic
End of data records use the last signal bar timestamp and that 4h bar's close.
This convention is explicitly counted: saved duration/excursion are truncated
for those records, not executable bar-open exits. The audit checks their price
against the final allowed 4h close, never later data.
