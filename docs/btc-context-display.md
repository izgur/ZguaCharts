# BTC Context Display

Open `/btc-context` from the main navigation. Separate display-only panels show
BTCUSDT perpetual closes, open interest and its adjacent-observation percentage
change, spot/perpetual taker-notional pressure, actual funding events, and basis.
Research candidates, frozen source files, costs, dates and outcome reports are
not read or changed. No buy/sell recommendations or inferred probabilities.

The view covers the last 48 hours. Sync is off by default; enabling it aligns
time ranges and crosshairs and bounds scrolling to shared available coverage.
15m/1h/4h selections govern price and pressure. Cached OI and basis remain at
their true 1h or 4h resolution; funding keeps actual event times. No 15m OI or
funding observations are invented. Units, source, stale state and coverage are
available per panel. Ordinary refresh reuses canvases.

The context API never contacts providers. It reads bounded public snapshot
caches and the existing spot/linear public journals only, at most two UTC day
files per feed and 32 MiB per file. Other symbols, partial/duplicate minutes,
incomplete flow intervals and malformed values are excluded. A 30-second shared
cache bounds repeated parsing; there are only three supported interval keys.

`scripts/start-btc-context.ps1` starts or reuses a separate hidden local SQLite
display-cache collector for BTC price/OI/funding/basis. It cannot use Neon, trade,
or touch research reports. Each interval is capped below seven days and at the
existing December 30 23:00 UTC authorization; it stops starting work two minutes
before its deadline. No active worker is extended. It is not a Windows startup
task; use the launcher to reuse an active process or renew after expiry.

Tests: `python -m unittest tests.test_btc_context`,
`node tests/btc_context_browser.js` (local test server on port 5001).

## Reported Liquidations

The separate `scripts/start-btc-liquidations-display.ps1` starts/reuses one
identity-verified hidden public BTCUSDT linear liquidation collector. Its interval
is below seven days and capped at the existing December 30 23:00 UTC authorization.
It never modifies research collectors, frozen code or campaign reports, and uses
no account credentials or database. Permanent failures require audit, not reset.

Public topic: `allLiquidation.BTCUSDT`. Bybit's position side `Buy` means a LONG
position was liquidated; `Sell` means SHORT. Red negative bars show longs, blue
positive bars show shorts. Magnitude is reported BTC quantity multiplied by
bankruptcy price, labeled **USDT reference**, not executed market-price notional,
realized loss, a predicted liquidation level or a global-exchange total.

Raw reported events keep event/receiver timestamps, quantity, side and bankruptcy
price. There is no unique event ID in this feed; identical reported occurrences
are preserved, not guessed to be duplicates. Journal limit: 16 MiB per UTC day;
exceeding it is an explicit permanent failure. No historical events are invented.

Coverage records every receiver-clock second during a confirmed, responsive
subscription. Complete minutes require all 60 second bins, no interruption and
no event-loop delay over 2.5 seconds. Initial, reconnect and unfinished minutes
are partial. This is subscription coverage, not proof of exchange completeness.
Only completely covered closed intervals may show zero observed liquidations.
Observed events in incomplete/current intervals remain visible with faded bars
and a partial label. Gaps and time before collection starts are not zero-filled.

Reader and collector tests use isolated fixtures:
`node tests/btc_liquidations_display.js` and
`python -m unittest tests.test_btc_liquidations`.

Provider specification:
https://bybit-exchange.github.io/docs/v5/websocket/public/all-liquidation

## CVD, VWAP, Positioning And Timeline

These are separate display calculations in `services/btc_context_tools.py`, not
research features, new hypotheses or changes to saved candidates. No additional
collector, account API or external database is introduced.

Spot/perpetual CVD sums taker buy minus sell USDT notional over complete closed
intervals. Each feed restarts at UTC midnight, loaded coverage start, or after a
missing interval. Resets use separate plotted line series, never a connecting
line. The interpretation disclosure names these boundaries. This is not a
full-history CVD. Zero-volume complete minutes can contribute zero delta.

Perpetual VWAP uses total reported trade notional divided by total BTC quantity,
not a candle typical-price approximation. Session VWAP requires uninterrupted
minutes from midnight UTC; anchored VWAP requires uninterrupted minutes from the
chosen UTC minute. Missing/invalid minutes stop that curve; only the next UTC
session can restart session VWAP. The anchor is explicitly UTC, minute-aligned,
within the loaded 48-hour window and completed. Curves are sampled at closed
interval endpoints and labeled by endpoint time, never before the chosen anchor.
Anchored VWAP does not reset at midnight. Missing base quantities cannot be
inferred from notional or closing price. The anchor query cache is bounded to
six combinations and no endpoint makes provider requests.

Price/OI context pairs consecutive OI snapshots with candle closes ending at
the matching timestamps (candle-open label plus native interval). No missing
snapshot is bridged. The 15m view directs users to native 1h/4h coverage. Four
descriptive price/OI direction combinations do not imply long/short intent or
causality; unchanged values are labeled explicitly. Latest 24 pairs are shown.

The timeline retains actual funding event timestamps, including zero rates.
Nonzero reported liquidation totals are explicitly labeled interval buckets,
not exact burst times. Partial/source-stale labels survive presentation. The
latest 40 rows are sorted by reported event/bucket time. This is not a return
study, signal score or causal attribution tool.

Verification: `python -m unittest tests.test_btc_context_tools
tests.test_btc_context tests.test_btc_liquidations`, plus the existing browser
test for UTC anchor apply/clear, CVD reset segmentation, histogram pixels,
optional sync, refresh canvas reuse, desktop/mobile layout and frame switching.

## Chart Workspace And Local Layout

The standalone **Chart + Context** link opens the existing chart workspace with
`context=1`, BTCUSDT and the selected supported timeframe. Its BTC Context toolbar
button opens/closes a separate same-origin context pane. Desktop uses adjacent
columns; narrow screens stack the context below the price chart. Other symbols,
sources and unsupported frames hide/disable BTC Context rather than presenting
BTC metrics as another market's data. Changing supported frames retains alignment.

The embedded route uses explicit `frame-ancestors 'self'` / `SAMEORIGIN` headers.
Other pages' production framing restrictions are unchanged. Both message
receivers check the exact expected window and same origin. Range linking uses
timestamps, is controlled by the existing optional Sync checkbox, and clips to
available coverage. No logical candle indexes cross frame boundaries. It is not
cross-market correlation or a trading signal.

Timeline timestamps are links. Standalone links carry a bounded event timestamp
and interval span to the chart workspace; embedded clicks focus the existing
chart without reloading it. Liquidations focus their labeled bucket, not an
invented exact event time. Out-of-coverage events report that state instead of
silently selecting an unrelated candle. Navigation invalidates older asynchronous
viewport restores, and opening/closing the pane preserves the selected window.

Coverage summarizes each panel's latest data and source update separately, with
current, partial, limited, stale, unavailable or collecting states. It is display
coverage, not a new research data-quality gate. Funding remains event-timed.

`zgua-btc-context-layout-v1` stores only validated browser-local settings: supported
frame, valid recent UTC anchor, panel visibility and Sync. Default Sync is off.
Expired anchors are discarded; corrupt/unsupported preferences fall back to
defaults. Panel controls and Reset layout never update account profiles or any
research state. Hidden panels do not restrict visible panels' sync bounds.

Tests: `node tests/btc_context_preferences.js`,
`node tests/btc_context_workspace_browser.js` and the existing standalone browser
test. Workspace browser tests use isolated synthetic candles, not research data,
to verify event navigation, range stability, frame changes, local reload state,
coverage, sender validation, desktop/mobile layout and close/reopen behavior.

## Read-Only Quality Inspector And Profiling

The Data Quality Inspector is lazy-loaded, independently of chart refresh. Its
GET endpoint `/api/market-data/btc-context/quality?day=YYYY-MM-DD` permits only
November 3-23 development dates through the current UTC day. Future dates,
path-like values and reserved validation dates are rejected before file reads.
It reads bounded primary spot journals, publication receipts and separately
sealed disagreement audits; no outcome report, strategy runner, private endpoint
or full shadow journal is used. It never writes evidence or changes exclusions.

Mature expected minutes are classified into disjoint proven, absent, partial,
conflicting, invalid and unproven counts. This is a display diagnostic, not a new
frozen gate. Unfinished trailing JSONL lines are excluded. Availability checks
require a unique exact-byte hash receipt, after minute end and by snapshot time.
Publication delay is measured from minute end, not network latency. The largest
100 unusable coverage groups are displayed; omitted group counts stay explicit.

Saved audit dates remain discoverable even when the current day has no saved
disagreements. Selected audit receipts and copied row hashes are verified using
Node's exact JSON.stringify convention in a bounded, hidden, network-free child
process. Missing/failed verification remains unverified. Current primary bytes
and publication receipts are checked separately. Shadow data is explicitly a
sealed audit copy; the full original shadow archive is not re-read. Neither a
hash match nor absence of a saved disagreement proves feed completeness.
Quality responses are cached for 60 seconds with at most three date entries.

The shared display-journal parser caches at most six stat-identified files,
retaining only BTC rows. A cache entry requires unchanged size/mtime across the
read, at most 8 MiB raw input and at most 4,000 BTC rows. Reads remain capped at
32 MiB; larger-but-readable files are not retained. Time/maturity filters still
run for every display request. No collector or frozen research reader imports
this cache. Only changing size/mtime invalidates a stable file entry; fixtures
verify append invalidation and unchanged data semantics.

The context API exposes Server-Timing and response-cache state. Display
Diagnostics reports request/JSON time, draw submission, next animation frame,
point/canvas counts, browser-observed long tasks and optional browser JS heap
estimates. These are display observations, not operating-system totals or proof
of collector latency. Instrumented before/after runs are saved separately under
`reports/ui-checks/btc-context-profile-{before,after}-20261116.json`. Live inputs,
warmup and machine load limit the comparison; no performance guarantee is made.

Timeline rows expose the selected event with aria-current. Newer/older buttons
and arrow-key focus navigation preserve native Enter activation. Refresh retains
the focused event link when still present. Escape closes a focused detail or the
embedded pane and restores focus to its toolbar button, without hijacking form
inputs. No keyboard action changes research settings or initiates trading.

Tests: `python -m unittest tests.test_btc_data_quality`,
`node tests/btc_context_quality_browser.js` and the existing workspace/standalone
browser suites. Fixtures cover evidence immutability, maturity denominators,
receipt failures, exact float serialization, cache invalidation and reserved-date
refusal. Browser tests include lazy loading, audit verification, gap links,
keyboard selection, diagnostics, and desktop/mobile layouts.
## Loading And Recovery

BTC Context displays named, fixed-height panel placeholders before its first
snapshot. All panels share one snapshot request; loading labels do not imply
independent panel requests or provider subscriptions. After four seconds a slow
request is marked explicitly; the existing fifteen-second timeout remains bounded.
Failures show a keyboard-accessible Retry command and distinguish initial failure
from a retained snapshot. HTTP errors, invalid snapshot shapes, offline state and
timeouts do not clear successfully plotted charts or their visible ranges.

Timeframe changes retain the old, explicitly labeled snapshot until a valid
replacement arrives. Retained timeline links and bucket spans use that snapshot's
timeframe. A successful change replaces the old charts. Ordinary refreshes reuse
canvases. Interval controls are disabled while a request is pending; duplicate
refresh/retry requests are suppressed. Reconnection updates the recovery message
but does not create an immediate automatic retry loop. The existing visible-page
sixty-second refresh schedule remains unchanged. No collector/research code or
costs were changed, and no server/provider requests were added.

`node tests/btc_context_loading_browser.js` uses isolated API fixtures for slow
first load, fifteen-second timeout, HTTP/invalid payload failures, offline retry,
reconnection, range/canvas retention, failed/successful timeframe replacement,
first-load failure wording and mobile fit. Existing workspace and panel browser
tests cover integration. This improves recovery presentation; it does not claim
to fix the underlying cold-load delay or prove resource-pressure causation.

## Saved Time Windows

Horizontal zoom/time windows are saved locally, separately for each panel and
15m/1h/4h selection, under `zgua-btc-context-views-v1`. Independent views and the
shared Sync window are distinct, so disabling Sync restores independent windows.
Existing layout/anchor/visibility preferences retain their separate version/key.
No account, database, research or collector state is used.

Views use absolute timestamps with interpolation for irregular grids, not bar
indexes that drift when rolling history adds or removes points. They are clamped
to loaded/shared coverage. Fully out-of-coverage, malformed, future, oversized or
expired preferences are ignored. Entries expire after 48 hours; input parsing is
bounded to 16 KiB and only known panel/interval keys are retained. Hidden panels
keep their saved windows rather than saving a collapsed hidden-container range.

Gesture saves are debounced; pagehide/visibility and timeframe changes flush the
current view. A failed timeframe request cannot overwrite the previous interval's
views. Ordinary refresh retains timestamps, including when coverage shifts.
Local-storage denial degrades to an in-memory view and a status message.

The scan-line toolbar icon resets time windows and restores price autoscaling
for the current interval only. It preserves other intervals, Sync, visibility,
anchor and research settings and makes no provider request. Manual vertical price
scale transforms are not persisted; this feature saves horizontal/time zoom.
When embedded with Sync enabled, the main chart's current range takes precedence
on reopening; the child clamps to its available shared coverage. Unsynced context
views remain independent. Explicit synced reset can update the main chart range.

Tests: `node tests/btc_context_views.js` and
`node tests/btc_context_views_browser.js`, plus existing loading, panel and
workspace regression suites. Browser fixtures cover reload/navigation, rolling
data, hidden panels, per-interval views, separate Sync, reset and denied storage.

## Read-Only Health Overview

The collapsed Health Overview lazily reads
`/api/market-data/btc-context/health`. Both route and service require
`ZGUA_LOCAL_ONLY=1`; otherwise the endpoint returns 404 before reading local
evidence. No PID, executable path, command line, raw error detail, candidate
state or strategy return is returned. No worker can be started/stopped from it.

The service uses fixed allowlisted runtime/status paths, at most 64 KiB per JSON
file and a ten-second memory cache. Native Windows read-only process queries
compare executable and exact 100-nanosecond creation identity; unavailable or
denied queries remain Unknown, not Running. Wrappers are labeled separately.
Process identity, status recency, connection/message/book state and worker
interval expiry are independent. The perpetual wrapper's start-only record is
labeled lifecycle evidence, not a periodic heartbeat. Missing statuses are Unknown.

Spot publication reads only bounded complete receipt-tail lines (16 KiB per
current/previous UTC day), excluding other symbols, malformed/future entries and
unfinished lines. Receipt metadata is not verified original-record integrity.
Development coverage reuses the existing date-guarded Data Quality Inspector and
always states the evidence day/as-of time; after November 23 it remains historical
development evidence. It never loads reserved validation coverage or outcomes.

Research dates are scheduled frozen protocol windows, not qualification or
permission to evaluate. Collection authorization flags/cap are checked separately.
Operational audit progress shows saved process, sample count and original end.
Completed findings require elapsed deadline/completed status plus a saved
completed additive review whose result hash and completion-reference fields
check out. That display explicitly says inputs were not re-read; it is not a full
source/input re-verification or a causal conclusion. Missing findings stay unknown.

The expanded, visible overview refreshes at most once per minute. Closed/background
views make no periodic health request. Failures retain a visibly dated previous
snapshot. There are no new collectors, network-provider calls, alerts or automatic
repairs. Existing study sources, costs, dates, gates and holdouts remain untouched.

## Accessibility

A skip link targets main content. The native panel selector focuses a labeled
panel; interval buttons also support arrow/Home/End focus movement without
launching a request until activation. Each chart has an accessible description
and an expandable table of its latest twelve timestamps, with UTC, series names,
units and partial/reset markers. Missing values say Unavailable, never zero.
Secondary non-histogram series are dashed as well as differently colored; chart
axis text is brighter/larger. Existing long/short liquidation labels/signs remain.

Reduced-motion preference disables CSS transitions/animations and kinetic chart
scrolling, including preference changes during a session. Programmatic panel
navigation uses nonanimated scrolling. Health statuses are textual, not color-only;
desktop tables become labeled, scrollable rows on mobile with visible keyboard
focus. Tests include reduced motion, skip link, panel/interval keyboard navigation,
value tables, line patterns, lazy health loading, failure retention and mobile fit.

Tests: `python -m unittest tests.test_btc_context_health` and
`node tests/btc_context_health_browser.js`, alongside the existing context suites.

## Display Performance (November 17)

Response cache lookup/publication holds a short lock; snapshot construction uses
a separate single-builder lock. Cached responses are serialized outside either
lock, so a slow different-interval build cannot block an existing cache hit.
Duplicate misses recheck the cache after waiting. Builder admission is bounded
to five seconds; busy responses return 503 with Retry-After rather than an
unbounded lock wait. The response cache still holds at most six snapshots for
thirty seconds; no new provider calls or background workers were introduced.

Liquidation journals now reuse the bounded parsed display journal cache. Their
16 MiB read cap, warning labels, duplicate records, incomplete-line exclusion,
coverage arithmetic and freshly read collector status remain unchanged. Cache
signatures include size, modification time and file identity. The parsed cache
retains at most eight files, each at most 8 MiB/4,000 BTC rows, with an aggregate
16 MiB source-byte budget (not a Python heap limit).

`scripts/profile_btc_context.py` captures development-only display inputs and
replays identical hashed bytes/as-of without network requests or research reads.
The November 17 evidence is under
`reports/ui-checks/btc-context-performance-20261117`. All three canonical snapshot
payloads matched exactly. Three-sample median warm rebuild times changed from
235 to 185 ms (1h), 234 to 201 ms (15m), and 199 to 174 ms (4h). Cold times were
mixed (517 to 498, 442 to 498, 441 to 444 ms), so no cold-load improvement is
claimed. In a deliberately blocked-builder fixture a cached request changed from
waiting 256 ms to completing independently in under 1 ms; this is not production
throughput or provider latency. Cold means application-cache cold, not OS cold;
host load and profiling overhead limit precision. Cache statistics are cumulative
within each benchmark run, including instrumentation, not comparable feed counts.

`tests.test_btc_context_performance` covers independent hits, duplicate misses,
bounded admission, exception recovery, append/truncation/replacement invalidation,
read caps, partial tails, duplicates and cache bounds. Frozen research, collectors,
timestamps, missing-data semantics, receipts and saved view behavior are unchanged.

## Linked Inspection, Pinning And Export

Inspection selects exact recorded UTC timestamps across panels independently of
chart-range Sync. Hover/click a chart or use the native timestamp selector; the
selected moment remains available after pointer exit. Each series is looked up
at that exact timestamp: no interpolation, nearest point, carried funding value
or fabricated zero. Other charts show a crosshair only when an exact observation
exists. Readouts retain partial, segment-start and stale-source labels, native
units and panel intervals. Bucket-start timestamps are not relabeled as OI
snapshot ends. The expanded Inspection table includes all panels, including hidden
ones, so omissions are explicit. Screen-reader users can use the native selector
and table without high-frequency hover announcements.

Pin freezes both the selected moment and the existing in-memory displayed
snapshot. Automatic/manual snapshot refresh and snapshot-changing controls are
blocked; range Sync and visibility remain separate view controls. Embedded frame
changes wait until release. The collapsed summary still shows Pinned and the
snapshot's original as-of timestamp remains visible. Freshness labels describe
the captured snapshot, not a continually updated assertion while pinned. Pin is
session-only; navigation/reload does not silently resurrect an old frozen snapshot.
Release resumes ordinary refresh behavior without forcing a provider request.

The download icon exports JSON containing the full displayed response (all
panels, warnings, coverage and original as-of), exact selected-time observations,
pin state, hidden-panel IDs and export UTC timestamp. It does not fetch newer
data, include health/research/account state or claim original-feed receipt
verification. Inspection-only JSON is not importable; journal backup restore is
separate below. No historical-feed replay, new collector, strategy signal or
reserved validation access is added. Local files and original receipts are not
modified. Browser Blob/download failures leave the snapshot intact.

Tests: `node tests/btc_context_inspection.js` and
`node tests/btc_context_inspection_browser.js`, plus the existing six display
regression suites and Python tests. Fixtures verify missing versus zero, sparse
funding, partial liquidation intervals, segment resets, independent cursor
linking, pin/refresh blocking, release, exact downloaded JSON, keyboard and mobile.

## Local Observation Journal

The collapsed Observation Journal uses a separate browser IndexedDB database,
`zgua-btc-observations-v1`. It is local to this browser profile and origin, not
an account journal, Neon table or server-side archive. Clearing site storage,
private browsing or browser eviction can remove it; explicit JSON exports are
the portable copies. Storage denial is reported, never disguised as a successful
save. No automatic eviction or account synchronization is added.

Saving requires an already pinned snapshot and records the full displayed
response, original UTC as-of/selected moment, interval, hidden-panel IDs,
warnings, coverage and a plain-text note (up to 2,000 characters). Limits are 50
entries, 2 MiB per serialized snapshot and 20 MiB total snapshot bytes; notes and
IndexedDB overhead are additional. Full storage rejects new saves without
deleting old observations. Entry and summary writes/deletes are atomic across
both stores, including concurrent tabs. SHA-256 checks the stored serialized
snapshot before opening/exporting; this detects byte changes, not provenance,
feed completeness or original-receipt verification. Notes can be edited without
rewriting snapshot bytes or their hash. Notes are rendered as text, never HTML.

Browse/search matches note words, interval and UTC dates. Individual entries can
be opened, edited, exported or deleted with an explicit inline confirmation.
Import is limited to the validated backup/individual-export flow below. There is
no strategy labeling/scoring. Snapshot data remains immutable; note updates have
a separate updated-at timestamp.

Opening an entry enters visibly marked Saved observation mode. It renders the
verified captured response directly, without making a newer context request.
Releasing the inspection pin allows looking around the saved data but does not
resume current-data polling. Interval/anchor/range-Sync controls stay disabled;
saved freshness labels are at-capture states. Current health/quality inspectors
remain separate read-only tools. The Current snapshot command restores the
previous in-memory response, pin, selected moment, interval, visibility and Sync;
it requests current data only if no prior response existed. Current layout/time
preferences are not overwritten during review. Navigating/reloading leaves review
mode; the saved observation remains in the journal.

Tests: `node tests/btc_context_journal.js` and
`node tests/btc_context_journal_browser.js`. Isolated fixtures cover durable
reload, exact review/no newer context requests, notes/search, HTML-safe text,
download contents, delete/cancel, racing saves, count/byte bounds, integrity
failures, storage denial, current-layout preservation and mobile fit. Collectors,
research protocols/candidates, reserved validation and original reports/receipts
are unchanged.

## Saved Observation Comparison

Compare observations inside the journal selects two distinct saved entry IDs.
Both snapshots are loaded through the journal's schema, metadata and SHA-256
checks. No current snapshot fetch, nearest timestamp, interpolation or stored
inspection-cache value is used to produce the comparison. Each side shows its
selected UTC moment, original snapshot UTC time, note, native interval/units,
recorded/missing/partial/stale status and expandable coverage/warnings. Signed
elapsed times distinguish selected moments from snapshot capture times; swapping
A/B reverses the direction rather than silently sorting chronologically.

Each row joins panel ID and exact series name. B minus A is computed only when
both exact selected-time points exist, snapshot and native intervals and units
match, neither point is partial and neither source was stale at capture. Duplicate
series names and nonfinite differences are unavailable. Percent-valued series
use percentage-point differences, not relative percent changes. Zero remains
recorded zero, never missing. These are descriptive value differences, not returns,
causal attribution, sample qualification or trading signals.

CVD differences additionally require the same known segment-start timestamp,
respecting captured break markers and loaded-coverage start. UTC-session VWAP
requires the same UTC session, and anchored VWAP requires the same explicit
anchor. Unknown VWAP series/baselines or different/reset CVD segments have no
computed difference. Conservative exclusions remain labeled instead of producing
apparently comparable values from different accumulators.

Current snapshot refresh and snapshot-changing controls pause while both journal
and comparison sections are open. An already running request may finish; no new
request is started by comparison. Closing either section restores normal refresh
eligibility, subject to the existing pin/review guards. Existing chart payload,
views and local preferences are not replaced. Embedded interval requests wait
until comparison closes. Search does not change comparison selections; a journal
reload/note edit/deletion clears the old result, preserves surviving selections
and prevents exporting stale/deleted comparisons. Integrity failures clear the
result and disable comparison export rather than fetching replacement data.

The download icon exports both captured snapshots, notes, IDs/hashes, comparison
rows, exclusion reasons, warnings and elapsed times as a separate JSON file.
No entry, snapshot bytes, receipt or note is modified. The responsive comparison
table scrolls within its focusable container; native selectors/buttons support
keyboard use. No collector, frozen study, candidate, fees/gates or holdout changes
are involved. Tests: `tests/btc_context_comparison.js` and
`tests/btc_context_comparison_browser.js`, alongside the existing context suites.

## Journal Backup And Restore

The journal toolbar offers full backup export and file-import preview. Export
reads entries and their summary index in one consistent readonly IndexedDB
transaction, checks index consistency, then verifies every snapshot checksum and
schema. A corrupted/missing entry fails the backup instead of silently omitting
it. Empty journals have valid empty backups. No database migration or external
storage service is needed.

Backup format `zgua-btc-observation-backup`, version 1, retains exact serialized
snapshot strings, SHA-256 hashes, IDs, notes, saved/updated UTC timestamps, selected
moments and metadata. An additional entries checksum covers that full entry array,
including notes/metadata. These are unsigned checksums, not authentication,
trusted authorship, exchange completeness or original-feed receipt verification.
Exports remain portable files; browser-local storage still is not a guaranteed
backup and can be cleared/evicted.

Selecting a file performs no journal writes. Preview checks file/schema/version,
BTCUSDT display-only scope, exact snapshot and metadata checksums, note/size/count
limits and existing-store integrity. It shows every proposed action, new entries,
duplicates, conflicts and post-import storage use. File input is capped at 45 MiB
before reading and after UTF-8 decoding; JSON nesting is bounded before object
allocation. Each snapshot remains capped at 2 MiB and the imported snapshot total
at 20 MiB, with at most 50 entries. Snapshot rendering also bounds date ranges,
native intervals, ordered timestamps, colors, numeric magnitude, point counts,
three-day plotted span and chart-segment counts. Unsafe object-property names
and malformed rendering metadata are rejected. These are display/input safety
guards, not strategy thresholds or research-protocol changes.

Exact duplicates, including duplicate content/note under a different ID, are
skipped. A conflicting ID keeps the existing record unchanged and is explicitly
listed; confirmation can add other new records without overwriting that conflict.
Added entries retain their original IDs, timestamps, notes, snapshot strings and
hashes. No automatic eviction, renaming or partial-overflow import is allowed.
Individual saved-observation JSON exports from the existing journal also restore:
their snapshot hash/metadata are checked, but that older format has no checksum
over its note. Inspection-only and comparison JSON are not journal backups.

Confirmation is an explicit separate command. Its private one-use preview token
is tied to the exact local entries/index state. The readwrite transaction rechecks
that state before adding either entries or summaries. Concurrent saves, note
changes, deletion, another import or inconsistent indexes require a new preview.
Quota/storage/constraint failure rolls back every write. Cancel or invalid files
leave existing observations and unsaved note drafts untouched. Reloading the
journal invalidates a preview; importing does not open snapshots, fetch provider
data, modify layout/time preferences, write server files or alter current data.

Tests: `tests/btc_context_backup.js` and `tests/btc_context_backup_browser.js`.
Isolated fixtures verify exact-byte full/legacy roundtrips, offline preview and
confirmation, cancel, duplicates/conflicts, count/byte/file limits, stale/racing
restores, simulated mid-import quota rollback, corrupt/nested/unsafe payloads,
empty backup, keyboard and mobile fit. The older quality browser regression now
checks verified historical rows separately from time-limited chart links: evidence
older than 48 hours stays visible but must not offer a broken loaded-chart link.

