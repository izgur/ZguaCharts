# BTCUSDT Bybit Spot execution quality

## Explicit window lag

Both `joinOpportunities` and `joinSpotExecutionOpportunities` accept
`lagMinutes` (integer 0 through 5, default 0). The requested window ends at
`floor(decisionTimeMs / 60000) * 60000 - lagMinutes * 60000` (exclusive).
Only window selection changes: publication must still precede the original
decision timestamp strictly, and staleness is measured against that original
timestamp. Returned window bounds include the lag; decision timestamps do not.

For `btc15m-entry-location-v3`, the preregistered execution-quality reporting
settings are `{lagMinutes: 1, windowMinutes: 1, maxAgeMs: 180000}`. At a 15m
boundary this selects the minute ending one minute before the decision,
allowing its post-completion publication to precede the decision. Lag 0 still
rejects the immediately preceding minute if its receipt is not yet published.
These settings support descriptive reporting only; no signal is enabled here.

## Publication receipts

```js
const { readSpotPublicationAvailability } = require('./scripts/btc_spot_execution_quality');
const publication = await readSpotPublicationAvailability({
  assessment: audit.assessment,
  // directory: optional; defaults to this project's reports/market-flow-spot
  // bounds: optional reduced streaming limits
  // asOfMs: optional observation cutoff; defaults to Date.now()
});
const joins = joinSpotExecutionOpportunities({
  assessment: audit.assessment,
  opportunities: forwardEntries,
  availabilityByMinuteMs: publication.availabilityByMinuteMs
});
```

Returns `{sourceFiles, availabilityByMinuteMs, summary}`. Summary contains
`asOfMs`, `counts` (records, malformed, acceptedMinutes, rejectedMinutes,
duplicateMinutes), `rejectionCounts`, and `publicationDelayAfterMinuteEndMs`.
CLI summaries include this separately as `publicationAvailability`.
Missing receipt files yield an empty availability map; older rows remain
unavailable for causal joins.

Only real calendar filenames `availability-YYYY-MM-DD.jsonl` are accepted;
malformed matching names or nonregular inputs abort. Receipts must identify
BTCUSDT Spot and match `sha256(JSON.stringify(exactAggregate))`, including
original key order. The assessment captures this digest before adding audit
fields as `aggregateRecordHash`, with `aggregateRecordCount`. A minute must
have exactly one complete, valid, nonconflicting aggregate and one receipt.
Repeated receipts (even identical), repeated aggregates, hash mismatches,
wrong markets, partials, and conflicts are rejected. Publication timestamps
must be integer milliseconds, at least minute end and both last receive
times, and no later than `asOfMs`. A receipt at the observation cutoff is
known, but a join still requires publication strictly before decision time.
An invalid receipt with an identifiable minute poisons that minute when
another receipt exists; malformed records without a minute are counted.
Unterminated tails are malformed and supply no availability.

`assessSpotPublicationAvailability({assessment, receipts, asOfMs, bounds?})`
exposes the same verification as a deterministic pure function; it requires
an explicit observation cutoff. Neither API writes receipts or changes the
collector. Receipt hashes attest correspondence, not cryptographic authorship;
use the trusted collector's append-completion receipts as the input.

## Callable API for btc15m-entry-location-v3

CommonJS exports `readSpotExecutionAudit` and `joinSpotExecutionOpportunities`
are the experiment-facing interface. Existing lower-level exports remain supported.

```js
const { readSpotExecutionAudit, joinSpotExecutionOpportunities } =
  require('./scripts/btc_spot_execution_quality');
const audit = await readSpotExecutionAudit({ costHurdleBps: 20 });
const joins = joinSpotExecutionOpportunities({
  assessment: audit.assessment,
  opportunities: forwardEntries,
  windowMinutes: 1,
  maxAgeMs: 120000,
  availabilityByMinuteMs: verifiedPublicationTimes
});
```

`readSpotExecutionAudit({bounds?, costHurdleBps?})` reads only this project's
`reports/market-flow-spot/bybit-spot-*.jsonl` regular files and writes nothing.
Returns `{schemaVersion: 1, market: {venue, category, symbol}, sourceFiles,
assessment, summary}`. `assessment` contains `{counts, metadataTypes, rows}`;
each row has `minute` (epoch milliseconds) and `quality`. Optional `bounds`
uses the limits documented below and may only reduce them.

Join inputs are objects `{opportunityId?, decisionTimeMs, ...entryFields}`.
Use actual 2026 forward decision timestamps. Do not shift 2025 historical
trade timestamps into current spot coverage or attach current flow by row
position. The join uses exact timestamp keys and rejects missing historical
windows; it does not fall back to the newest available flow.
`availabilityByMinuteMs` maps the original minute epoch to independently
verified publication epoch, in milliseconds.

Each join returns `{opportunityId, opportunity, decisionTimeMs, accepted,
rejectionReason, rejectedMinuteMs, windowStartMs, windowEndExclusiveMs,
minutes}`. Accepted results have null rejection fields and the completed
minute rows in chronological order. Rejections have empty `minutes` and a
reason: `invalid-decision-time`, `missing`, `partial`, `conflicting`, `invalid`,
`invalid-market-or-aggregate`, `unknown-or-invalid-availability`,
`not-available`, or `stale`. Window bounds describe the requested window even
when rejected. No wall-clock default is used for decision timestamps.

Run `node tests/btc_spot_execution_quality.js` for deterministic checks. Run
`node scripts/btc_spot_execution_quality.js` for a read-only stdout report.
Optional `--output NEW_NAME.json` exclusively creates a new file inside
`reports/research-campaigns`; existing files cannot be overwritten.

The streaming reader caps total bytes (256 MiB), line bytes (64 KiB), records
(500000), distinct minutes (100000), and files (366). Exceeding a bound aborts
the audit instead of reporting a truncated success. Unterminated file tails
are counted as malformed, even if they contain parseable JSON. Metadata is
counted separately. Only explicitly identified Bybit Spot BTCUSDT minute rows
enter the assessment. Identical canonical JSON objects are duplicates;
different objects at the same minute quarantine that entire minute, including
complete/partial disagreements. No missing minute is interpolated.

`assessQuality(records)` is pure. `summarize(assessment, {costHurdleBps: 20})`
reports consecutive valid windows, sample counts, minute-mean spread
percentiles, last-pair event/receive lags, and absolute open-to-close movement
against an explicitly assumed round-trip cost hurdle. Missing book/trade
samples, invalid endpoints or event times, and non-explicit completeness fail
quality checks. This is a descriptive audit, not strategy validation.

`joinOpportunities(assessment, opportunities, options)` accepts numeric epoch
milliseconds or objects with `decisionTime` (other entry fields are preserved).
Options are `windowMinutes` (1 by default), `lagMinutes` (0, bounded 0..5), `maxAgeMs` (120000), and
`availabilityByMinute`, a mapping from minute epoch to independently verified
aggregate availability epoch. All times use milliseconds. Raw collector rows
lack publication timestamps: receive timestamps alone do not establish when a
completed aggregate became available. Do not manufacture availability evidence
from the minute end or the collector's nominal flush delay.

Joins require every minute in the requested lag-adjusted window, with
availability strictly before decision time and no earlier than minute end or
either last receive time. Exact equality at decision time is rejected. Every
joined minute's last book and trade receive times must satisfy the age bound.
Unknown availability, conflicts, partials, stale rows, and gaps reject the
whole opportunity. Later rows are never used to replace a missing window.
The full input must be assessed first so later duplicate conflicts quarantine
earlier copies too. Conservative quarantine may use later integrity evidence
to reject a window; it never supplies later price information to an entry.

Endpoint movement does not reveal intraminute touch order, queue position, or
execution. An endpoint touch is not evidence of a limit fill. No guaranteed
limit fills or maker profitability are simulated or claimed.
