# Observer Audit, 3 November 2026

The user confirmed that today's spot gap was an internet outage. No strategy
thresholds, missing raw minutes or frozen study dates are changed because of it.
The disconnected period is missing evidence, not a zero return or a backfill.

Five stopped legacy observers have verified development, ablation and observer
receipts. Their observer/development dataset identifiers agree. All five saved
development gates are REJECTED. No later unfinished observation markers or
validation/holdout stage files were found. This audit reads saved metadata and
the latest bounded ledger record, not reserved candle periods; it does not
revalidate old candle coverage or establish independent performance.

Disposition: retire the observer processes for btc15m-priceaction-v2,
btc-1h-priceaction-v1, btc-4h-priceaction-v1, btc-1h-priceaction-v2 and
btc-4h-priceaction-v2. No processes need stopping: these workers were already
absent. No candidate identity, start date, state, receipt or original result is
reset. Separate observer-disposition.json files record the decision and source
file hashes; launcher guards reject accidental restarts. The status reader
labels retirement separately from a current runtime failure and retains the
previous error as historical context.

The 15m wrapper's last error was Research policy/code changed; new experiment
required. Do not bypass this guard, recalculate its frozen hash or silently
switch to current code. The four frozen hourly/four-hour engines remain intact.
There is no qualified reason to resume these redundant rejected controls now.

Gross results cannot be reconstructed from the legacy net-only aggregate
summaries; the audit marks gross unavailable, not estimated. Original costs
are disclosed alongside net metadata. No new profit claim or strategy search
is made by retirement.

Continue only the already-authorized live paper watcher, public linear/spot
collection, original bounded checkpoint and separately frozen prospective
six-cell protocol. The latter's development begins November 3 UTC; validation
remains locked until December 15 UTC. Daily checks are run by the existing
monitor. This does not create a new always-on strategy process. No account
orders, leverage, Neon connections or final-holdout evaluation are enabled.

Tests: node tests/observer_disposition.js, node tests/research_status.js,
node tests/btc_prospective_flow_v1.js and launcher denial checks.
