const assert = require('assert'), d = require('../scripts/btc_prospective_diagnostics_v1');
const M = 60000, start = Date.parse('2026-11-03T00:00:00Z');
const plan = { developmentStart: start, developmentEnd: start + 21 * 86400000, validationStart: start + 21 * 86400000,
  timeframes: [{ name: '15m', minutes: 15 }, { name: '1h', minutes: 60 }, { name: '4h', minutes: 240 }], rules: ['continuation', 'absorption'], thresholds: { takerImbalance: .5, depthImbalance: 0 } };
const rows = Array.from({ length: 650 }, (_, i) => { const minute = start + i * M; return { minute, quality: 'complete', partial: false, aggregateRecordCount: 1,
  type: 'minute', source: 'bybit', category: 'spot', symbol: 'BTCUSDT', bookSamples: 30, trades: 50, meanSpreadBps: .1,
  open: 100 + i * .01, close: 100 + i * .01 + .005, buyNotional: 80, sellNotional: 20, meanDepthImbalance: .2,
  firstTradeTime: minute + 1000, lastTradeTime: minute + 50000, lastEventTime: minute + 50000,
  lastBookEventTime: minute + 59000, lastReceiveTime: minute + 50001, lastBookReceiveTime: minute + 59001 }; });
const snapshot = { bounds: { start, end: start + 650 * M }, asOfMs: start + 650 * M,
  assessment: { rows }, availabilityByMinuteMs: Object.fromEntries(rows.map(r => [r.minute, r.minute + 75000])) };
const before = JSON.stringify(snapshot), result = d.diagnose(snapshot, plan);
assert.equal(result.coverage.expectedClosedMinutes, 650);
assert.equal(result.coverage.completeAggregateMinutes, 650);
assert.equal(result.coverage.publicationProvenMinutes, 649); // Last receipt is after as-of.
assert.equal(result.coverage.longestUninterruptedMinutes, 649);
assert.equal(result.coverage.fullyCoveredUtcDays, 0);
assert.equal(result.coverage.frames.find(f => f.timeframe === '4h').fullyProvenBars, 2);
for (const f of result.funnels) {
  assert.equal(f.scheduledDecisions, Math.ceil(650 / plan.timeframes.find(t => t.name === f.timeframe).minutes));
  assert.equal(Object.values(f.firstFailureCounts).reduce((a, b) => a + b, 0) + f.alignedOutcome, f.scheduledDecisions);
  assert(f.rules[0].flowFiltered.count > 0);
  assert.equal(f.rules[1].flowFiltered.count, 0);
  assert.equal(f.rules[1].flowFiltered.netBps, null);
}
assert.equal(JSON.stringify(snapshot), before);
const clone = () => JSON.parse(before);
const gap = clone(); gap.assessment.rows = gap.assessment.rows.filter(r => r.minute !== start + 30 * M);
const g = d.diagnose(gap, plan);
assert.equal(g.coverage.missingMinutes, 1);
assert.equal(g.funnels[0].firstFailureCounts.decision_minute_missing, 1);
assert(g.coverage.gaps.some(w => w.start === start + 30 * M && w.minutes === 1));
const empty = { ...snapshot, assessment: { rows: [] }, availabilityByMinuteMs: {} };
const e = d.diagnose(empty, plan);
assert.equal(e.coverage.publicationProvenMinutes, 0);
assert.equal(e.coverage.missingMinutes, 650);
assert(e.funnels.every(f => f.firstFailureCounts.decision_minute_missing === f.scheduledDecisions));
const late = clone(); late.availabilityByMinuteMs[start + 28 * M] = start + 31 * M;
assert(d.diagnose(late, plan).funnels[0].firstFailureCounts['feature:not-available'] > 0);
const weak = clone(); weak.assessment.rows.forEach(r => { r.buyNotional = 55; r.sellNotional = 45; });
const w = d.diagnose(weak, plan).funnels[0].rules[0];
assert(w.evaluableOutcomeEvidence.momentumPass > 0);
assert.equal(w.evaluableOutcomeEvidence.takerPassAfterMomentum, 0);
assert(w.evaluableOutcomeEvidence.independentWithinMomentum.depthPass > 0);
assert.equal(w.flowFiltered.grossBps, null);
const badDepth = clone(); badDepth.assessment.rows.forEach(r => { r.meanDepthImbalance = -.1; });
const b = d.diagnose(badDepth, plan).funnels[0].rules[0];
assert(b.evaluableOutcomeEvidence.rejectedDepth > 0);
assert.equal(b.flowFiltered.count, 0);
const duplicate = clone(); duplicate.assessment.rows.push(duplicate.assessment.rows[0]);
assert.throws(() => d.coverage(duplicate, plan), /duplicate/);
const validation = clone(); validation.bounds = { start: plan.validationStart, end: plan.validationStart + M };
assert.throws(() => d.coverage(validation, plan), /Development-only/);
const unknown = clone(); unknown.availabilityByMinuteMs = {};
assert.equal(d.coverage(unknown, plan).publicationProvenMinutes, 0);
const report = { asOfMs: snapshot.asOfMs, key: 'fixture', ...result };
assert.match(d.markdown(report), /Fees Only/);
assert.match(d.markdown(report), /not independent days/);
console.log('Diagnostics: exact schedules, missing decisions, causal receipts, partial-day coverage, uninterrupted windows, fixed gates and gross/net cohorts passed');
