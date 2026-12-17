# Additive Operational Review

Run `node scripts/review_btc_operational_audit.js 20261116T221508Z`.

The separate read-only review verifies the original sampler/reporter source pins,
copies a bounded complete-line prefix of the operational samples and saves a
dated immutable input/manifest/result/receipt plus reviewer source copy under
`reports/research-campaigns/btc-operational-review-v1`. Directory identities include
input and reviewer-source hashes, with distinct partial/completed suffixes.
Completed-window labeling requires the elapsed deadline, completed original
status and verified original manifest/input/result/source receipt. Identical outputs are reused; partial
or conflicting outputs require audit. No trade/quote journal, outcome, candidate,
validation/holdout or database is opened. Original audit files remain unchanged.

## Verified Interpretation Issue

The original observer timestamps each sample before querying Windows counters
and reading worker statuses. Some queries take several seconds. The pinned
original reporter compares newer status timestamps against the sample start and
can flag them as future-clock warnings even when they fall inside that sample's
measured duration. These flags do not demonstrate collector stalls or clock faults.
Missing status PID reads can likewise create apparent original worker transitions.

The additive review retains the original summary in full. Separately it identifies
status updates within the polling window, evaluates health at approximate poll
end, records unreadable/missing status as missing evidence, and counts a worker
transition only when adjacent statuses both have actual integer PIDs. Poll end is
not an exact timestamp for each status read. No retrospective source/data repair,
collector restart, original-result rewrite or gate modification is performed.

The November 17 preliminary snapshot (79 samples, through November 16 23:33 UTC)
identified 17 within-poll timing artefacts, two missing shadow status reads and
zero separate poll-end health warnings. This is an incomplete operational sample,
not proof of uninterrupted feeds or raw-trade completeness. The event worker's
bounded interval renewed normally; current worker identities were verified.

Resource-pressure observations may include development/browser-test activity.
Original pressure/warning co-occurrence must not be interpreted as a causal
collector failure, especially before removing the timing-artefact interpretation.
Publication metadata is not measured network latency or a verified raw feed.

## Final Review

The original audit remains scheduled to finish November 17 at 22:15 UTC,
23:15 Europe/Ljubljana. Do not terminate or extend it or score its final report
early. After its status is completed, run the additive reviewer again and verify
its receipts alongside the original final report. Preserve both interpretations.
If the original worker fails, audit that failure rather than resetting its session.
No collector repair is warranted from the preliminary evidence alone.

`node tests/btc_operational_review.js` covers within-poll timing artefacts, truly
future/stale/disconnected statuses, missing evidence, real versus apparent PID
changes, and partial/completed-window labeling using isolated fixtures.
