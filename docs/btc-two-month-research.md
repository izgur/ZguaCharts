# BTC Research Window: November-December 2026

Review deadline: 31 December 2026, 00:00 Europe/Ljubljana. This is a
research budget, not a profitability promise or authorization to trade.
BTCUSDT only; intended signal timeframes 15m, 1h and 4h.

## Collection

`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-btc-spot-supervisor.ps1 -RenewAuthorizedInterval`

The explicit renewal switch reads the local collection authorization. It
reuses identity-verified active workers, renews expired intervals in chunks
shorter than seven days and caps new intervals at the review deadline.
It does not replace or extend an active worker. The daily monitor must invoke
it again after a chunk expires; continuity across that boundary is not guaranteed.
Existing paper candidate states and frozen research artifacts remain unchanged.

## Evidence And Decisions

1. Continue publication-proof collection and inspect missing minutes, reconnects
   and execution alignment before interpreting signals.
2. Continue the existing frozen spot checkpoint through its original November 6
   deadline. Its rolling split is descriptive, not fresh validation. Do not edit
   that protocol to disguise an extension.
3. Before November 6, prepare a separately versioned prospective protocol using
   the completed audit as background: bounded hypotheses, explicit costs,
   distinct development and future validation dates, and minimum sample gates.
   Do not consume reserved historical holdouts. Actual account fees are still
   unknown and must be confirmed before claiming account-specific profitability.
4. Review weekly. Reject weak entries before tuning exits; only test partial
   exits/trailing stops against a fixed entry baseline with a bounded comparison.
   No new search is launched by this authorization alone.
5. At the deadline report the strongest adequately tested result, or no credible
   edge. Insufficient samples remain insufficient; do not weaken gates to finish.

The separate protocol is now implemented in `scripts/btc_prospective_flow_v1.js`;
see `docs/btc-prospective-flow-v1.md` for fixed dates, gates and cost views.
Public collection is authorized through the review deadline; independent
validation and a tradable strategy have not yet been produced.

## November 3 Maintenance Decision

See `docs/observer-disposition-20261103.md`. Five old price-action observers
were already stopped and failed their saved development gates. They are now
explicitly retired; do not restart them or remove their disposition files.
The original research and candidate states remain preserved. Status reports
verify disposition evidence hashes and show retirement instead of stale errors.
The prospective six-cell experiment and existing paper watcher remain separate.

The user confirmed no internet during the observed November 3 spot gap,
07:47-17:25 UTC. This known historical outage is not a reason to change the
collector or research thresholds. It is also not permission to ignore new stale
data or a future outage. Reconnection has recovered; continue freshness checks.
Keep fixed windows and gates even if the lost minutes mean insufficient samples.

After each saved development checkpoint, run
`node scripts/btc_prospective_diagnostics_v1.js` for separate proof-covered minute
coverage and exact entry-funnel counts. See `docs/btc-prospective-diagnostics-v1.md`.
These diagnostics use frozen development snapshots only; never tune rules based
on frequent blockers or preview validation. Stronger concurrency/corruption tests
use isolated temporary fixtures and leave the actual frozen runner unchanged.

## Completed Three-Step Lab

The user authorized a separate sequential cost-aware-structure, price-response
and past-only-relative-pressure investigation. It completed under
`reports/research-campaigns/btc-cost-structure-flow-lab-v1/`; see its `results.md`
and `followup-review-20261103.md`. All12 fixed screens failed qualification.
The small4h positive base-cost mean is not a qualified result: doubled costs,
entry delay, sample and uncertainty gates fail. Flow samples are insufficient.

This lab used reused historical development and one recorded-flow snapshot;
it is not fresh validation and does not change the active prospective protocol.
`node scripts/btc_cost_structure_flow_lab_v1.js` now only verifies/preserves
the completed artifacts; do not tune/restart it, rewrite receipts, promote a
strategy or launch its followup proposals automatically. The user subsequently
authorized the separate risk-relative-room comparison. It completed with no
qualifier; see `docs/btc-risk-relative-room-v1.md`. Do not tune or restart that
completed screen. Quote-based shadow execution and continuity support were
subsequently authorized and implemented separately on November 6; see
`docs/btc-collection-support-v1.md`. They do not change the frozen study.

## November 3 Continuation Check

The user authorized continuing the unchanged prospective study. All four active
worker identities were verified; paper health, fresh linear/spot collection and
spot supervisor health were checked. Local storage diagnostics confirmed SQLite,
local-only mode and no remote connection attempt.

The November 3 daily development checkpoint, diagnostics and old cost-view report
already existed and were preserved, not rescored. The next daily development
checkpoint can be saved on November 4 UTC (01:00 Europe/Ljubljana), using the
existing monitor. Coverage in the saved November 3 snapshot is not current live
coverage and retains the acknowledged internet outage.

The original bounded followup has six eligible days and can reach at most nine
calendar days by its November 6 deadline, below its fourteen-day gate. Do not
extend/relabel it or lower the gate. Continue the separately frozen prospective
protocol; development ends November 24 UTC, validation remains locked until
December 15 UTC, and no reserved holdout is consumed.

## November 9 Recovery And Review

After the old paper and linear runs completed their bounded lifetimes, their
absence and resulting gaps were audited and the existing launchers restored
them. The user then authorized automatic recovery and separate execution/sample
reviews. See `docs/btc-worker-recovery-and-review-v1.md`. A separate hidden
recovery monitor was added without interrupting the existing spot guardian.
Permanent failures and possible orphan children require audit, not resets.
Future paper/linear launches are capped by a bounded wrapper; existing healthy
workers were preserved. Data-quality readiness is not strategy qualification.

## Separate Event-Flow Experiment

The user subsequently authorized message-level BBO-event pressure and dense
scheduled quote measurements, plus a separately frozen three-cell prospective
comparison. See `docs/btc-event-flow-prospective-v1.md`. Its development starts
November 11 UTC; it does not score the November 24-December 15 reserved period.
Its own validation starts December 15 and is locked until December 30 23:00 UTC.
New cadence-specific sample gates are explicit and do not alter the original
study's gates. Public collection remains capped at the existing authorization.
