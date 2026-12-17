'use strict';
const assert = require('node:assert/strict');
const L = require('../scripts/btc_lagged_exposure_math_v1');
function run() {
  require('./btc_monthly_benchmark_audit_v1').run();
  const start = Date.UTC(2023, 0, 1) / 1000;
  const days = Array.from({length: 8}, (_, i) => ({time: start + i * L.DAY, price: 100 + 2 * i}));
  const opens = new Map(days.map(d => [d.time, d.price]));
  const exposures = new Map(Array.from({length: 9}, (_, i) => {
    const time = start + (i - 1) * L.DAY; return [time, {time, weight: i % 3 === 0 ? 0 : .1}];
  }));
  const result = L.simulate(days, opens, exposures);
  assert(result.decisions.every(d => d.sourceTime === d.time - L.DAY));
  assert.equal(result.decisions[0].targetWeight, 0, 'use previous day, not evaluation-day exposure');
  const later = new Map(exposures); later.set(days[0].time, {time: days[0].time, weight: .9});
  const changed = L.simulate(days, opens, later);
  assert.deepEqual(changed.decisions[0], result.decisions[0]);
  assert.equal(changed.decisions[1].targetWeight, .9, 'an exposure change takes effect one day later');
  const prefix = L.simulate(days.slice(0, 5), opens, exposures);
  assert.deepEqual(prefix.rows.slice(0, -1), result.rows.slice(0, 4));
  assert.deepEqual(prefix.decisions, result.decisions.slice(0, 4));
  assert(result.trades.filter(t => t.reason === 'lagged-exposure-target').every(t => Math.abs(t.postTradeWeight - t.targetWeight) < 1e-10));
  assert(Math.abs(result.trades.reduce((s, t) => s + t.feeCurrency, 0) - result.feesCurrency) < 1e-8);
  const flat = new Map([...exposures].map(([time]) => [time, {time, weight: 0}]));
  assert(L.simulate(days, opens, flat).rows.every(r => r.net === 10000));
  const capped = new Map([...exposures].map(([time]) => [time, {time, weight: 2}]));
  assert(L.simulate(days, opens, capped).decisions.every(d => d.targetWeight === 1));
  assert.throws(() => L.simulate(days, opens, new Map()), /Missing lagged/);
  assert.throws(() => L.simulate(days, new Map(), exposures), /Missing daily/);
  const t = {entryFillTime: start, exitFillTime: start + 5 * L.DAY, size: 1, exitReason: 'normal'};
  assert.equal(L.sourceExposure([t], start, 100, 10000, start + 7 * L.DAY).weight, 0);
  const before = L.sourceExposure([t], start + L.DAY, 100, 10000, start + 7 * L.DAY);
  assert.equal(before.weight, .01);
  assert.deepEqual(before, L.sourceExposure([{...t, exitFillTime: start + 6 * L.DAY, exitFillPrice: 1e9}], start + L.DAY, 100, 10000, start + 7 * L.DAY));
  assert.throws(() => L.sourceExposure([t, t], start + L.DAY, 100, 10000, start + 7 * L.DAY), /Overlapping/);
  assert.throws(() => L.sourceExposure([], start, Infinity, 10000, start + L.DAY), /Invalid exposure/);
  assert.equal(L.sourceExposure([{...t, exitReason: 'End of data', exitFillTime: start + 4 * L.DAY}], start + 6 * L.DAY, 100, 10000, start + 7 * L.DAY).weight, .01);
  return {passed: true, checks: ['inherited cost/cash/prefix fixtures', 'exact 24h source lag',
    'same-day exposure cannot change current target', 'future exit changes cannot change earlier exposure',
    'source pretrade boundary', 'legacy terminal exposure', 'exclusive long-only cap', 'missing input refusal',
    'cash baseline', 'target and fee ledger reconciliation']};
}
module.exports = {run};
if (require.main === module) console.log(JSON.stringify(run()));
