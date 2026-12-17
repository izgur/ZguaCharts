# Prospective Entry Funnel And Coverage Diagnostics

Run `node scripts/btc_prospective_diagnostics_v1.js` after the daily frozen
development checkpoint. It reads only the latest completed DEVELOPMENT snapshot,
verifies frozen source/plan and result/input receipts, and saves separate JSON
and Markdown under `reports/research-campaigns/btc-prospective-diagnostics-v1/`.
Existing reports are preserved and hash checked. No always-on worker is needed.

## Coverage

The denominator is all expected closed minutes in the saved development window,
not the observed first/last price range. Warmup is excluded. Missing, partial,
conflicting and invalid rows are counted separately. A complete aggregate without
publication evidence is not called usable. Publication availability is checked
against the snapshot's original as-of time, not the time this diagnostic runs.

Outputs include proof-covered minutes/percentage, per-UTC-day counts, uninterrupted
proof-covered windows, largest gaps, full UTC days and minute-based day equivalents.
Equivalent days are not independent calendar days. For each frame, aligned fully
covered bars are disclosed separately from entry opportunities or trades.

## Entry Funnel

All scheduled 15m/1h/4h decision times are counted, including absent decision
minutes that the original strategy builder cannot consider. The sequential funnel
reports decision availability, accepted lagged feature windows, valid features,
mature outcomes, complete outcome coverage and aligned entry/exit price proxies.
Every scheduled decision is reconciled to an eligible outcome or exactly one
first failure. Missing observations are not zero-return observations.

Per rule, momentum, taker and depth checks are counted in fixed order. Independent
taker/depth pass counts within each momentum cohort disclose order effects; they
are not profitable counterfactual trades. Feature-only evidence is separated from
the subset with mature/evaluable outcomes. Nonoverlapping baseline/filtered cohort
counts must reproduce the frozen report exactly. Gross/fees-only/net values for
the filtered cohort must also match. No parameters are optimized.

Spot cost views retain the frozen 0.1% fee per side, plus assumed 2bps slippage
per side for net; EU 0.25% and doubled-cost sensitivities remain in JSON. Actual
account fees and executable fills remain unverified. Empty cohorts are null,
not zero profit. Data-quality diagnostics do not qualify a tactic.

## Stronger Integrity Tests

`node tests/btc_prospective_diagnostics_v1.js` covers missing decisions, causal
publication timing, coverage denominators/windows, gate attribution, duplicate
minutes and development-only boundaries.

`node tests/prospective_integrity_isolation.js` executes the unchanged frozen
runner against a redirected temporary filesystem and a blocked fake data reader.
It checks corrupt snapshots/receipts, unsafe scope, concurrent exclusive locks,
the second worker leaving the first worker's lock intact, interrupted-run refusal,
and early-validation rejection. It never creates a real campaign lock, reads raw
market outcomes or changes frozen reports. The original source hash is rechecked.

The status reader validates diagnostic receipts and displays the snapshot as-of
time; it does not claim the saved coverage is current live coverage. This extra
report neither changes gates nor permits validation previews or holdout access.
