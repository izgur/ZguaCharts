# Bounded Operational Audit

Separate read-only BTCUSDT collection reliability observer, authorized November
16, 2026. No orders, accounts, network requests, database, candidate changes,
research scoring, holdout reads or collector restarts. Local-only is mandatory.

Start once: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/watch-btc-operational-audit.ps1`

The launcher uses a named mutex, saved PID/executable/start-tick identity and
an orphan-worker check. It reuses an active audit, never extends it. An ended,
failed or ambiguous saved session requires review, not automatic replacement.
The observer also holds its own lifetime mutex. It stops after 24 hours or the
existing public collection deadline, whichever comes first. It is not a new
research protocol or permission to extend any worker interval.

Every 60 seconds it samples local Windows CPU, RAM, aggregate physical-disk
queue/throughput, workspace free space, saved worker identities and direct-child
CPU/memory. It reads bounded health/status JSON and the last 16 KiB of spot
publication metadata, including the previous UTC day around midnight. Incomplete
tail lines are ignored. Original row hashes are NOT verified by this observer.
It never opens trade/quote journals or any strategy result/outcome file.

Samples are append-only in a separate dated directory under
`reports/research-campaigns/btc-operational-audit-v1`. At most 1,441 samples and
32 MiB are permitted. Slow samples/sleep skip polling opportunities rather than
burst-catching up; missing observation intervals and observer duration are
reported. Counter failures remain warnings/unavailable, not healthy zero values.

`config/local/btc-operational-audit-runtime.json` records the observer identity
and original deadline. Session `status.json` reports observing/completed/failed.
After the deadline it automatically runs `report_btc_operational_audit.js`,
which checks pinned source hashes and writes an immutable report plus manifest,
sample and result hashes. A partial result/receipt pair requires audit; re-running
only preserves an identical completed result. No current study receipt is edited.

The report deduplicates observed receipts, excludes pre-start/future receipts,
distinguishes worker changes from counter increments, records missing counter
coverage, publication delays and descriptive co-occurrence with high host load.
Pressure flags are CPU >=90%, available RAM <10%, aggregate disk queue >=2.
These hardware-dependent labels are not strategy/data qualification gates.
One-minute polling misses shorter events and intermediate publications. Host
counters are not collector-specific. Co-occurrence cannot establish causation;
publication delay is not network/execution latency. A clean day cannot establish
raw-feed completeness or explain earlier disagreements. Results may be inconclusive.

The frozen reconnect watchdog already has isolated fixtures for failed handshakes,
retry, inactive OPEN sockets and deadline cleanup. Run these unchanged, alongside
the separate new observer fixtures:

```
node tests/btc_shadow_reconnect_v1.js
node tests/btc_operational_audit.js
powershell -NoProfile -ExecutionPolicy Bypass -File tests/btc_operational_audit.ps1
```

Next review: inspect completed evidence after 24 hours; fix only a demonstrated
operational fault with a separate tested repair and preserved worker deadlines.
If evidence is inconclusive, retain that result. Never reconstruct missing trades,
remove disagreements from readiness gates or tune frozen study rules.

## First Authorized Run

Session `20261116T221508Z` began November 16 at 22:15:08 UTC and ends November
17 at 22:15:08 UTC (23:15 Ljubljana). Observer PID 71896 is saved separately
from all research workers. Repeating the launcher reused this exact identity
and deadline. All nine saved research identities matched in initial samples.

The first Windows host-counter query timed out and remains explicitly unavailable.
Subsequent samples acquired counters; this was not treated as a collector failure
or reason to restart anything. Initial browser first-load exceeded the existing
15-second display timeout; a warmed-cache Chart + Context workflow passed desktop,
mobile, range/focus, saved-layout and keyboard checks. This is not proof that cold
loads are fixed. Retain it as a display-performance observation for the next review.

Observer sample wall duration fell from about 17 seconds on the first sample to
about 4 seconds by sample four. That is wall time, not CPU usage. Windows counter
queries, browser tests and other host workloads can influence measurements; the
observer is not a zero-overhead or controlled-causality experiment. No strategy
conclusions can be drawn from these operational samples.

Node fixtures passed for delayed publication, stale status, reconnect increments,
worker transitions, missing counters, interval/symbol boundaries and isolated
full report receipt/tamper/partial-write handling. PowerShell identity and bounded
receipt-tail fixtures passed. Existing isolated shadow reconnect tests passed.
Local storage inspection reported SQLite, local-only and no remote connection
attempt. No research collector was restarted or modified for this implementation.
