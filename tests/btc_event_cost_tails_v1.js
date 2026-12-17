const assert = require('assert');
const { analyze, distribution } = require('../scripts/report_btc_event_cost_tails_v1');
const anchor = 60000;
function quote(offset, extra = {}) {
  const at = anchor + offset;
  return { type: 'dense-quote', anchor, requestedOffsetMs: offset, actualOffsetMs: offset,
    schedulerDelayMs: 0, at, receivedAt: at, eventAt: at,
    bids: [[99, 1000]], asks: [[101, 1000]], ...extra };
}
const cell = (r, offset = 100, size = 1000) => r.cells.find(c => c.requestedOffsetMs === offset && c.quoteNotionalUSDT === size);
assert.deepStrictEqual(distribution([]), { count: 0, median: null, p95: null, p99: null, tailSampleWarning: 'Fewer than 100 samples; p99 is not a stable tail estimate' });
assert.strictEqual(distribution(Array.from({ length: 100 }, (_, i) => i + 1)).p99, 99);
assert.throws(() => distribution([NaN]), /Non-finite/);
const r = analyze([quote(0), quote(100, { bids: [[100, 1000]], asks: [[102, 1000]] })], anchor, anchor + 62075);
const c = cell(r);
assert.strictEqual(c.counts.expected, 2);
assert.strictEqual(c.counts.absent, 1);
assert.strictEqual(c.counts.paired, 1);
assert(Math.abs(c.distributionsBps.buyVwapChangeBps.median - 10000 / 101) < 1e-9);
assert(Math.abs(c.distributionsBps.spreadDepthChangeBps.median) < 1e-9);
assert(c.distributionsBps.sameBookGrossBps.median > c.distributionsBps.assumedBybitSpotFeeNetBps.median);
assert.strictEqual(c.distributionsBps.sameBookLossBps.p99, -c.distributionsBps.sameBookGrossBps.median);
const stale = cell(analyze([quote(100, { receivedAt: anchor - 1001 })], anchor, anchor + 2075));
assert.strictEqual(stale.counts.staleQuote, 1);
assert.strictEqual(stale.distributionsBps.sameBookGrossBps.count, 0);
const missing = cell(analyze([quote(100)], anchor, anchor + 2075));
assert.strictEqual(missing.counts.missingBaseline, 1);
assert.strictEqual(missing.distributionsBps.buyVwapChangeBps.median, null);
const depth = cell(analyze([quote(100, { asks: [[101, .01]] })], anchor, anchor + 2075));
assert.strictEqual(depth.counts.incompleteDepth, 1);
assert.throws(() => analyze([quote(0), quote(0)], anchor, anchor + 2075), /Duplicate/);
assert.strictEqual(analyze([quote(0)], anchor, anchor + 2074).expectedBursts, 0);
const invalid = cell(analyze([quote(100, { bids: [[102, 100]] })], anchor, anchor + 2075));
assert.strictEqual(invalid.counts.invalidBook, 1);
const late = cell(analyze([quote(100, { at: anchor + 180, actualOffsetMs: 180, schedulerDelayMs: 80 })], anchor, anchor + 2075));
assert.strictEqual(late.counts.lateScheduler, 1);
console.log('Execution-cost tails: isolated fixtures passed');
