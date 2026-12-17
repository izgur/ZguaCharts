'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Readable } = require('node:stream');
const { createHash } = require('node:crypto');
const { readSpotPublicationAvailability, assessSpotPublicationAvailability } = require('../scripts/btc_spot_execution_quality');
const { assessQuality, summarize, joinOpportunities, auditFiles, readSpotExecutionAudit, joinSpotExecutionOpportunities } = require('../scripts/btc_spot_execution_quality');
const M = 60000;
function row(minute = M, changes = {}) {
  return { type: 'minute', source: 'bybit', category: 'spot', symbol: 'BTCUSDT', minute, partial: false,
    bookSamples: 50, trades: 100, meanSpreadBps: 1, open: 100, close: 101,
    firstTradeTime: minute + 1, lastTradeTime: minute + 59000, lastEventTime: minute + 59000,
    lastReceiveTime: minute + 59100, lastBookEventTime: minute + 58000, lastBookReceiveTime: minute + 58100, ...changes };
}
const good = assessQuality([row(), row(2 * M), row(4 * M)]);
assert.deepEqual(summarize(good).coverageWindows, [
  { start: M, endExclusive: 3 * M, samples: 2 }, { start: 4 * M, endExclusive: 5 * M, samples: 1 }
]);
assert.equal(summarize(good).bookSamples, 150);
assert.equal(summarize(good).minuteMeanSpreadBps.count, 3);
const dirty = assessQuality([row(), { ...row() }, row(M, { close: 102 }), row(M, { close: 102 }),
  row(2 * M, { partial: true }), row(3 * M, { symbol: 'ETHUSDT' }), row(4 * M, { source: 'binance' }),
  row(5 * M, { category: 'linear' }), { type: 'connected' }, null]);
assert.equal(dirty.counts.exactDuplicates, 2);
assert.equal(dirty.counts.conflictingRecords, 1);
assert.equal(dirty.counts.wrongMarket, 3);
assert.equal(dirty.counts.metadata, 1);
assert.equal(dirty.counts.malformed, 1);
assert.equal(dirty.rows[0].quality, 'conflicting');
assert.equal(dirty.rows[1].quality, 'partial');
assert.equal(summarize(dirty).bookSamples, 0);
const opts = { availabilityByMinute: { [M]: 2 * M + 15000, [2 * M]: 3 * M + 15000 } };
const join = (a, t, extra = {}) => joinOpportunities(a, [t], { ...opts, ...extra })[0];
assert.equal(join(good, 2 * M + 15001).accepted, true);
assert.equal(join(good, 2 * M + 15000).reason, 'not-available');
assert.equal(join(good, 2 * M + 1000).reason, 'not-available');
assert.equal(join(good, 2 * M - 1).reason, 'missing');
assert.equal(join(good, 2 * M + 15001, { availabilityByMinute: {} }).reason, 'unknown-or-invalid-availability');
assert.equal(join(good, 2 * M + 15001, { maxAgeMs: 100 }).reason, 'stale');
assert.equal(join(good, 3 * M + 15001, { windowMinutes: 2 }).rows.length, 2);
assert.equal(join(good, 5 * M + 15001, { windowMinutes: 2 }).reason, 'missing');
assert.equal(join(dirty, 2 * M + 15001).reason, 'conflicting');
assert.equal(join(dirty, 3 * M + 15001).reason, 'partial');
assert.equal(join(assessQuality([row(M, { partial: undefined })]), 2 * M + 15001).reason, 'partial');
assert.equal(assessQuality([row(M, { bookSamples: 0 })]).rows[0].quality, 'invalid');
assert.equal(join(good, NaN).reason, 'invalid-decision-time');
assert.equal(join(good, { decisionTime: 2 * M + 15001, entry: 100 }).accepted, true);
assert.deepEqual(good.rows.map(r => r.minute), [M, 2 * M, 4 * M]);
assert.throws(() => assessQuality([row(), row(2 * M)], { maxMinutes: 1 }), /bound/);
assert.throws(() => assessQuality([row(), row()], { maxRecords: 1 }), /bound/);
assert.throws(() => summarize(good, { costHurdleBps: -1 }), /hurdle/);
assert.equal(assessQuality([row(), row(M, { partial: true })]).rows[0].quality, 'conflicting');
const forwardMinute = Date.UTC(2026, 9, 24);
const forwardAssessment = assessQuality([row(forwardMinute)]);
const forwardOptions = { assessment: forwardAssessment,
  availabilityByMinuteMs: { [forwardMinute]: forwardMinute + M + 15000 } };
const entries = [
  { opportunityId: 'forward-1', decisionTimeMs: forwardMinute + M + 15001, entryPrice: 101 },
  { opportunityId: 'historical-2025', decisionTimeMs: Date.UTC(2025, 9, 24) + M + 15001 },
  { opportunityId: 'at-publication', decisionTimeMs: forwardMinute + M + 15000 },
  null
];
const joined = joinSpotExecutionOpportunities({ ...forwardOptions, opportunities: entries });
assert.equal(joined[0].accepted, true);
assert.equal(joined[0].opportunityId, 'forward-1');
assert.equal(joined[0].opportunity.entryPrice, 101);
assert.equal(joined[0].windowStartMs, forwardMinute);
assert.equal(joined[0].windowEndExclusiveMs, forwardMinute + M);
assert.equal(joined[0].rejectionReason, null);
assert.equal(joined[0].minutes.length, 1);
assert.equal(joined[1].rejectionReason, 'missing');
assert.deepEqual(joined[1].minutes, []);
assert.equal(joined[2].rejectionReason, 'not-available');
assert.equal(joined[3].rejectionReason, 'invalid-decision-time');
assert.equal(joinSpotExecutionOpportunities({ assessment: forwardAssessment, opportunities: [entries[0]] })[0].rejectionReason,
  'unknown-or-invalid-availability');
const exact = row(forwardMinute);
const receipt = { symbol: 'BTCUSDT', category: 'spot', minute: forwardMinute,
  availableAt: forwardMinute + M + 15000, recordHash: createHash('sha256').update(JSON.stringify(exact)).digest('hex') };
const receiptOptions = { assessment: forwardAssessment, asOfMs: receipt.availableAt + 1000 };
const verify = (receipts, extra = {}) => assessSpotPublicationAvailability({ ...receiptOptions, receipts, ...extra });
assert.equal(verify([receipt]).availabilityByMinuteMs[forwardMinute], receipt.availableAt);
assert.equal(verify([]).summary.counts.acceptedMinutes, 0);
for (const receipts of [[receipt, receipt], [receipt, { ...receipt, recordHash: '0'.repeat(64) }],
  [{ ...receipt, recordHash: '0'.repeat(64) }], [{ ...receipt, availableAt: forwardMinute + M - 1 }],
  [{ ...receipt, symbol: 'ETHUSDT' }], [{ ...receipt, category: 'linear' }]]) {
  assert.deepEqual(verify(receipts).availabilityByMinuteMs, {});
}
assert.equal(verify([receipt], { asOfMs: receipt.availableAt - 1 }).summary.rejectionCounts['future-publication'], 1);
for (const records of [[exact, exact], [exact, { ...exact, close: 999 }], [{ ...exact, partial: true }], []]) {
  assert.deepEqual(verify([receipt], { assessment: assessQuality(records) }).availabilityByMinuteMs, {});
}
const reordered = Object.fromEntries(Object.entries(exact).reverse());
assert.deepEqual(verify([receipt], { assessment: assessQuality([reordered]) }).availabilityByMinuteMs, {});
const lateReceive = row(forwardMinute, { lastReceiveTime: receipt.availableAt + 1 });
assert.deepEqual(verify([{ ...receipt, recordHash: createHash('sha256').update(JSON.stringify(lateReceive)).digest('hex') }],
  { assessment: assessQuality([lateReceive]) }).availabilityByMinuteMs, {});
const receiptJoin = joinSpotExecutionOpportunities({ assessment: forwardAssessment, opportunities: entries,
  availabilityByMinuteMs: verify([receipt]).availabilityByMinuteMs });
assert.equal(receiptJoin[0].accepted, true);
assert.equal(receiptJoin[1].rejectionReason, 'missing');
assert.equal(receiptJoin[2].rejectionReason, 'not-available');
const boundary = Date.UTC(2026, 9, 24, 12, 15);
const boundaryAssessment = assessQuality([row(boundary - 2 * M), row(boundary - M)]);
const boundaryOptions = { assessment: boundaryAssessment,
  opportunities: [{ opportunityId: '15m-boundary', decisionTimeMs: boundary }],
  windowMinutes: 1, maxAgeMs: 180000,
  availabilityByMinuteMs: { [boundary - 2 * M]: boundary - M + 15000, [boundary - M]: boundary + 15000 } };
assert.equal(joinSpotExecutionOpportunities(boundaryOptions)[0].rejectionReason, 'not-available');
const lagged = joinSpotExecutionOpportunities({ ...boundaryOptions, lagMinutes: 1 })[0];
assert.equal(lagged.accepted, true);
assert.equal(lagged.decisionTimeMs, boundary);
assert.equal(lagged.opportunity.decisionTimeMs, boundary);
assert.equal(lagged.windowStartMs, boundary - 2 * M);
assert.equal(lagged.windowEndExclusiveMs, boundary - M);
assert.equal(lagged.minutes[0].minute, boundary - 2 * M);
assert.equal(joinSpotExecutionOpportunities({ ...boundaryOptions, lagMinutes: 1, maxAgeMs: 60000 })[0].rejectionReason, 'stale');
assert.equal(joinSpotExecutionOpportunities({ ...boundaryOptions, lagMinutes: 1,
  availabilityByMinuteMs: { [boundary - 2 * M]: boundary } })[0].rejectionReason, 'not-available');
assert.equal(joinSpotExecutionOpportunities({ ...boundaryOptions, lagMinutes: 1,
  availabilityByMinuteMs: { [boundary - 2 * M]: boundary + 1 } })[0].rejectionReason, 'not-available');
for (const lagMinutes of [-1, 6, 0.5, NaN, Infinity, '1', null]) {
  assert.throws(() => joinSpotExecutionOpportunities({ ...boundaryOptions, lagMinutes }), /Invalid join options/);
}
assert.equal(joinOpportunities(boundaryAssessment, [boundary], { lagMinutes: 1, maxAgeMs: 180000,
  availabilityByMinute: boundaryOptions.availabilityByMinuteMs })[0].accepted, true);
assert.equal(joinSpotExecutionOpportunities({ ...boundaryOptions, lagMinutes: 5 })[0].rejectionReason, 'missing');
// Read this existing source as malformed JSONL to exercise streaming without fixtures or writes.
(async () => {
  // In-memory filesystem doubles exercise the public streaming reader without writing fixtures.
  const originalOpen = fs.promises.opendir, originalStream = fs.createReadStream;
  let names = ['availability-2026-10-24.jsonl'], payload = JSON.stringify(receipt) + '\n';
  fs.promises.opendir = async () => (async function* () { for (const name of names) yield { name, isFile: () => true }; })();
  fs.createReadStream = () => Readable.from([Buffer.from(payload)]);
  try {
    const result = await readSpotPublicationAvailability(receiptOptions);
    assert.equal(result.availabilityByMinuteMs[forwardMinute], receipt.availableAt);
    assert.equal(result.sourceFiles.length, 1);
    payload += payload;
    assert.deepEqual((await readSpotPublicationAvailability(receiptOptions)).availabilityByMinuteMs, {});
    payload = JSON.stringify(receipt);
    assert.equal((await readSpotPublicationAvailability(receiptOptions)).summary.counts.malformed, 1);
    await assert.rejects(readSpotPublicationAvailability({ ...receiptOptions, bounds: { maxBytes: 1 } }), /Byte bound/);
    await assert.rejects(readSpotPublicationAvailability({ ...receiptOptions, bounds: { maxLineBytes: 1 } }), /Line bound/);
    payload = JSON.stringify(receipt) + '\n' + JSON.stringify(receipt) + '\n';
    await assert.rejects(readSpotPublicationAvailability({ ...receiptOptions, bounds: { maxRecords: 1 } }), /Record bound/);
    names = ['availability-2026-02-30.jsonl'];
    await assert.rejects(readSpotPublicationAvailability(receiptOptions), /ISO filename/);
    names = ['availability-not-a-date.jsonl'];
    await assert.rejects(readSpotPublicationAvailability(receiptOptions), /ISO filename/);
    names = ['availability-2026-10-24.jsonl', 'availability-2026-10-25.jsonl'];
    await assert.rejects(readSpotPublicationAvailability({ ...receiptOptions, bounds: { maxFiles: 1 } }), /File bound/);
    names = [];
    assert.deepEqual((await readSpotPublicationAvailability(receiptOptions)).availabilityByMinuteMs, {});
  } finally { fs.promises.opendir = originalOpen; fs.createReadStream = originalStream; }
  await assert.rejects(readSpotExecutionAudit({ bounds: { maxFiles: 0 } }), /Invalid bound/);
  const parsed = await auditFiles([__filename]);
  assert(parsed.counts.malformed > 0);
  assert.equal(parsed.rows.length, 0);
  await assert.rejects(auditFiles([__filename], { maxBytes: 1 }), /Byte bound/);
  await assert.rejects(auditFiles([__filename], { maxLineBytes: 1 }), /Line bound/);
  console.log('BTC spot execution-quality tests passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
