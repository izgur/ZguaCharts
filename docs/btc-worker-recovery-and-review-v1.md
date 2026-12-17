# BTC Worker Recovery And Progress Review V1

Implemented November 9, 2026. Paper-only. Frozen strategy code, dates, fees,
thresholds, candidates and reserved holdouts are unchanged.

## Safe Recovery

The original spot guardian remains untouched. A separate hidden recovery monitor
owns only the paper watcher and existing linear collector. Start/reuse it with:

`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-btc-collection-support.ps1 -Worker recovery`

The launcher checks PID, executable and exact start time, then uses a named
mutex. The monitor reuses active workers without restarting them. Only an absent
worker without permanent failure is restored through its existing launcher.
Permanent errors, ambiguous wrapper health and possible orphan children require
audit rather than another child. Missing market evidence is never fabricated.

Every twenty seconds recovery checks the unchanged authorization. It cannot
renew beyond December 30, 2026 at 23:00 UTC. Future launches use a separate
bounded wrapper around the unchanged original paper/linear command; current
healthy workers were not replaced. Intervals are at most seven days and capped
at the overall authorization. The wrapper requests child termination one second
before the end and enforces termination at the cap. It writes only operational
health; it never edits candidates or research receipts. Abrupt termination or
an interrupted state write still requires audit; no zero-loss guarantee is made.

The paper launcher keeps its existing mutex; the linear launcher now also has
one and uses unique launch log names. Both preserve active identity-verified
instances. Saved wrapper completion permits renewal; saved failure blocks it.

Health: `config/local/btc-worker-recovery-health.json` and, after future bounded
launches, `config/local/bounded-paper-health.json` / `bounded-linear-health.json`.
The monitor runtime is `config/local/btc-recovery-runtime.json`.

No active guardian was killed: automatic safety review rejected a reload.
The non-disruptive sidecar was started only after proving its absence and
verifying both existing workers resolved to reuse. This adds supervision, not
another paper/linear instance. No operating-system startup task was installed.

## Separate Evidence Review

After a fresh execution report and readiness assessment:

`node scripts/review_btc_research_progress_v1.js`

The runner verifies the immutable development snapshot, frozen plan, readiness
input/result receipts and linked execution-report receipt. It writes one
immutable review per development snapshot under `btc-research-progress-review-v1`.
Execution costs are reviewed only if the existing fixed engineering gate passed.
The runner is blocked from November 24 UTC; validation is not previewed.

Quote views disclose counts, gross same-book visible-depth loss, assumed global
spot 0.1%-per-side fee net, and EU 0.25%-per-side sensitivity. Visible spread
and depth are already included; the fixed strategy slippage is not added twice.
These are not executable fills, latency costs or strategy profit. Ten-second
samples cannot establish subsecond execution behavior; no latency grid was run.
Actual account fees remain unverified, and frozen strategy costs stay unchanged.

The feasibility table shows each cell's count, distinct episode days, gross,
assumed fees-only/net and doubled-cost net. It also shows remaining sample needs
and a constant-pace illustration. That illustration is not a forecast or an
assumption of independent daily observations. Missing coverage, regimes and
clustering limit its meaning. The 100-episode/seven-day development gates remain.

November 9: 15m continuation has nine episodes; constant observed pace would
illustrate roughly 28 by the development end, below 100. All six cells are
sample-insufficient. This triggers no threshold change, relabeling, extension,
exit optimization, strategy promotion or early validation access.

## Verification

- `node tests/btc_worker_recovery_v1.js`
- `powershell -NoProfile -ExecutionPolicy Bypass -File tests/btc_recovery_policy.ps1`
- `node tests/btc_collection_support_v1.js`
- `node scripts/btc_prospective_flow_v1.js --prepare`

Unit fixtures cover clean/error/deadline exits, local-only child scope, command
allowlisting, hard caps, active reuse, absent restoration, permanent-error audit,
potential orphan protection and development-only feasibility. Live reuse tests
must preserve paper/linear PIDs and the original spot guardian PID.
