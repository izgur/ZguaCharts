# BTC Assessment Readiness V1

Read-only with respect to research evidence, workers, candidates and frozen
protocols. Saves its own immutable JSON/Markdown summary and receipts. Does not
run a strategy, collector, checkpoint, validation or final-holdout assessment.
Existing benchmark variations remain closed.

## Inputs And Scope

Verify both frozen source/plan receipts. Select only dated DEVELOPMENT results
before their fixed November 24 end, preferring `development-final` only after
that boundary. Validate scope/bounds before opening their input snapshots, then
verify input/result receipt links. No validation filename is selected or opened,
even after date eligibility. Only the reporter's own summaries are written.

Show all nine fixed cells: original six-cell 100-episode gates and separate event
cadence-specific 100/60/20 development gates, days/blocks, gross, assumed-fees-only,
net, EU sensitivity and doubled-cost views. Economic values are means in BASIS
POINTS per episode, not compounded account returns. Null for empty cohorts.
Required validation counts are shown as plan metadata, never scored outcomes.
No tuning, forecasting, ranking or qualification through this report.

Use linked original saved diagnostics for absent/partial/unproven coverage.
Event input retains only accepted rows, so classify its shortfall as unaccepted
or absent; do not invent a missing-cause breakdown. Clearly show snapshot time
and age, rather than implying live data or silently generating a newer snapshot.

Show latest receipt-linked PRE-DEVELOPMENT-END shadow readiness, its linked input
and execution report, separate from strategy gates. Passing dataset-review gates
does not verify fills, resolve historical disagreements or qualify a strategy.
List prior pre-cutoff collector disagreement audits separately; do not silently
replace original records, discard old disagreements or restart healthy workers.

## Boundary Fixtures

The exact frozen original/event runner source is executed with a virtual filesystem,
virtual clock and isolated empty/sentinel journals. Actual disk reads are limited
to source code and registered plan metadata. All fixture writes remain in memory.
Tests cover just-before and exact November 24 sealing, clamped development bounds,
preserved sealed checkpoints, event journal date limits and refusal of original
validation before December 15 and event validation before December 30 23:00 UTC.
They never assess an actual validation result or modify a frozen source.

These fixtures verify boundary behavior on isolated inputs, not a guarantee of
complete real-market coverage or a successful production assessment.

## Handoff

Development ends November 24, 2026 at 00:00 UTC (01:00 Ljubljana). At that point
the existing `--checkpoint` runners seal/preserve fixed development; this reporter
does not invoke them. Original validation date eligibility is December 15 at
00:00 UTC (01:00 Ljubljana). Event validation date eligibility and overall
collection end are December 30 at 23:00 UTC (December 31 midnight Ljubljana).
Dates permit review only under the existing frozen protocols, never promotion.

```powershell
$env:ZGUA_LOCAL_ONLY='1'
node tests/btc_assessment_readiness_v1.js
node scripts/report_btc_assessment_readiness_v1.js
```

Output: `reports/research-campaigns/btc-assessment-readiness-v1/`.
One immutable report per UTC day and source/input identity. Matching reruns verify
and preserve it. Changed evidence creates a separate identity, not an overwrite.
An incomplete attempt fails closed. No database/network access or live orders.
