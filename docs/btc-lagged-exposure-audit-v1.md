# BTC 4h Lagged Exposure Audit V1

Final authorized benchmark variation, November 21, 2026. This is a separately
registered descriptive audit, not a strategy search or revival of rejected Plan1
stages. Existing BTCUSDT 4h breakout rules and saved states remain unchanged.

## Fixed Comparison

Use the same previously inspected development period as both prior audits:
2023-01-01 to 2025-10-06 exclusive, UTC. The only allowed price input is the
hash-verified BTC spot fixed-history 4h input, with its verified 5m coverage.
Never open combined datasets, reserved historical/final blocks or either frozen
prospective validation. No new calibration, frequency grid or threshold tuning.

At each UTC day's first 4h open D, target the breakout's BTC market-value/net-
equity weight observed at midnight D minus EXACTLY 24 hours. Source observations
are pretrade closes: fills stamped exactly at the observation boundary are not
included yet. The initial target uses December 31, 2022, from allowed development;
missing evidence is refused, not replaced with zero. Cap target at 100%; negative
or invalid weights fail. Zero observed exposure is a legitimate cash allocation.

Reconstruct source equity using the original saved entry quantities and fees,
realized trades only when settled, and contemporaneous closed-bar prices. Preserve
the original audit's forced-terminal timestamp treatment: final close outcomes
must not appear early. A future trade exit price cannot affect an earlier target.

Use the previously tested post-cost buy/sell sizing equations at each daily open,
assuming Bybit global spot taker fees 0.1% per side and 2 bps slippage per side.
Charge every actual adjustment, initial allocation and terminal liquidation;
no terminal-day target adjustment. Floating dust below 1e-12 BTC is not a trade.
No leverage, shorting or cash interest. Actual account fees remain unverified.
Exact open-price-based targeting is an idealized model, not a verified fill.

Report unchanged breakout and all previous passive controls alongside the new
control: gross, fees-only, modeled net, daily-close DD, daily volatility, sampled
exposure, execution counts and costs. Gross/fees-only use the costed quantity
path, not independently resized frictionless portfolios. Daily marks precede
new daily adjustments, except the explicitly settled terminal liquidation.

## Interpretation And Stop

This control is a DELAYED COPY of strategy allocation. It embeds the breakout's
own historical decisions; it is not an independent baseline, randomized placebo,
or exactly exposure/risk-matched portfolio. One-day lag and daily aggregation
shift exposures and omit intraday stops/entries, so any profit difference cannot
causally isolate all timing alpha. All outcomes are reused development and these
benchmark questions were motivated by prior inspection. No significance,
independent validation or trading-readiness claim follows.

This completes the benchmark variation sequence. No automatic additional lag,
frequency, target, filter, risk scaling, observer or search is permitted by this
audit. No old gate is weakened. Preserve all results and await the separately
frozen study assessment windows rather than repeatedly fitting new controls.

## Integrity

Before scoring, freeze this document, runner/math/tests and dependency hashes,
previous audit plan/completion/results and original Plan1/input/cell lineage.
Test exact source lag, same-day/future exclusion, prefix stability, post-cost
accounting, exposure cap, missing input refusal and terminal handling using only
isolated fixtures. Use an exclusive lock and write-once preparation/evaluation
attempts, results and completion receipts; interrupted attempts require audit.
Local-only, network-disabled execution; no database, orders or collector restart.

```powershell
$env:ZGUA_LOCAL_ONLY='1'
node tests/btc_lagged_exposure_audit_v1.js
node scripts/btc_lagged_exposure_audit_v1.js prepare
node scripts/btc_lagged_exposure_audit_v1.js run
```
