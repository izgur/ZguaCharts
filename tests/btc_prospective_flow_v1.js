const assert = require('assert');
const p = require('../scripts/btc_prospective_flow_v1'), c = require('../scripts/btc_research_cost_views');
const start = Date.parse('2026-11-03T00:00:00Z'), M = 60000;
const plan = { developmentStart: start, developmentEnd: start + 21 * 86400000, validationStart: start + 21 * 86400000, validationEnd: start + 42 * 86400000,
  timeframes: [{ name: '15m', minutes: 15 }, { name: '1h', minutes: 60 }, { name: '4h', minutes: 240 }], rules: ['continuation', 'absorption'],
  thresholds: { takerImbalance: .5, depthImbalance: 0 }, alpha: .05 / 6, gates: { developmentEpisodes: 100, validationEpisodes: 50, developmentDays: 7, validationDays: 3, minimumBlocks: 3 } };
assert.throws(() => p.stageBounds(plan, 'validation', plan.validationEnd - 1), /locked/);
assert.deepEqual(p.stageBounds(plan, 'validation', plan.validationEnd), { start: plan.validationStart, end: plan.validationEnd });
assert.equal(p.stageBounds(plan, 'development', plan.validationEnd).end, plan.developmentEnd);
assert.throws(() => p.stageBounds(plan, 'holdout', start), /Unknown/);
assert.equal(c.spotViews(100, 100).grossBps, 0);
assert(Math.abs(c.spotViews(100, 100).bybitFeesOnlyBps - ((.999 / 1.001) - 1) * 10000) < 1e-9);
const v = c.spotViews(100, 101);
assert(v.grossBps > v.bybitFeesOnlyBps && v.bybitFeesOnlyBps > v.netBps && v.netBps > v.euNetBps);
assert.throws(() => c.spotViews(0, 100));
assert.equal(c.summarize([]).grossBps, null);
assert(p.selectRule({ priceMomentumBps: -1 }, 'absorption'));
assert(!p.selectRule({ priceMomentumBps: -1 }, 'continuation'));
const rows = Array.from({ length: 650 }, (_, i) => { const minute = start + i * M; return { minute, quality: 'complete', partial: false,
  type: 'minute', source: 'bybit', category: 'spot', symbol: 'BTCUSDT', bookSamples: 30, trades: 50, meanSpreadBps: .1,
  open: 100 + i * .01, close: 100 + i * .01 + .005, buyNotional: 80, sellNotional: 20, meanDepthImbalance: .2,
  firstTradeTime: minute + 1000, lastTradeTime: minute + 50000, lastEventTime: minute + 50000,
  lastBookEventTime: minute + 59000, lastReceiveTime: minute + 50001, lastBookReceiveTime: minute + 59001 }; });
const availability = Object.fromEntries(rows.map(r => [r.minute, r.minute + 75000]));
const bounds = { start, end: start + 650 * M };
const built = p.buildRows({ rows }, availability, bounds.end, plan, bounds);
assert(built.rows.length > 0);
for (const frame of plan.timeframes) {
  const selected = built.rows.filter(r => r.timeframe === frame.name); assert(selected.length > 0);
  assert(selected.every(r => r.entryTime % (frame.minutes * M) === 0 && r.exitTime - r.entryTime === frame.minutes * M));
}
assert.equal(p.buildRows({ rows }, {}, bounds.end, plan, bounds).rows.length, 0);
const late = { ...availability, [start + 28 * M]: start + 31 * M };
assert(!p.buildRows({ rows }, late, bounds.end, plan, bounds).rows.some(r => r.entryTime === start + 30 * M));
assert(built.rows.every(r => r.exitTime + M <= bounds.end));
const evaluations = p.evaluate([], plan, 'development');
assert.equal(evaluations.length, 6); assert(evaluations.every(r => !r.passes && r.failures.includes('insufficient_episodes')));
console.log('Prospective flow: fee views, original-time availability, stage locks, cadence, crossing exclusion and sample gates passed');
