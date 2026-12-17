'use strict';
const assert = require('node:assert/strict');
const M = require('../scripts/btc_breakout_benchmark_math_v1');
function run() {
  const t = {side: 'long', entryFillTime: 10, exitFillTime: 20, entryFillPrice: 100.02, size: 1,
    takerFeePct: .1, slippageBps: 2, grossPnl: 10, feePaid: .209998, netPnl: 9.748002, exitReason: 'fixture'};
  assert.equal(M.strategyMark([t], 10, 100, 30).net, 10000, 'boundary fill is not known at prior close');
  assert(Math.abs(M.strategyMark([t], 15, 100, 30).net - 9999.87998) < 1e-8);
  assert(Math.abs(M.strategyMark([t], 21, 110, 30).net - 10009.748002) < 1e-8);
  const terminal = {...t, exitReason: 'End of data'};
  assert(Math.abs(M.strategyMark([terminal], 25, 105, 30).net - (10000 + 105 - 100.02 - .10002)) < 1e-8);
  assert.equal(M.strategyMark([terminal], 30, 110, 30).gross, 10010);
  assert.throws(() => M.strategyMark([t, t], 15, 100, 30), /overlapping/);
  const training = [{time: 0, price: 100, net: 10000}];
  for (let i = 1; i <= 365; i++) {
    const r = i % 2 ? .01 : -.005, p = training.at(-1);
    training.push({time: i * M.DAY, price: p.price * (1 + r), net: p.net * (1 + .1 * r)});
  }
  const exposure = M.sizing(training, 365 * M.DAY);
  assert(Math.abs(exposure.fraction - .1) < 1e-12);
  assert.throws(() => M.sizing([...training, {time: 366 * M.DAY, price: 1e9, net: 1}], 365 * M.DAY), /prior UTC year/);
  assert.throws(() => M.sizing(training.slice(1), 365 * M.DAY));
  assert(Math.abs(M.sizing(training.map(r => ({...r, net: r.price * 100})), 365 * M.DAY).fraction - 1) < 1e-12);
  let levered = 10000;
  const highVol = training.map((r, i) => {
    if (i) levered *= 1 + 2 * (r.price / training[i - 1].price - 1);
    return {...r, net: levered};
  });
  assert.equal(M.sizing(highVol, 365 * M.DAY).fraction, 1);
  const days = [{time: 0, price: 100}, {time: M.DAY, price: 110}, {time: 2 * M.DAY, price: 120}];
  const passive = M.passiveMarks(days, 100, .1, .1, .02), q = 1000 / (100.02 * 1.001);
  const expectedNet = 10000 + q * (119.976 - 100.02) - q * (100.02 + 119.976) * .001;
  assert(Math.abs(passive.rows.at(-1).net - expectedNet) < 1e-8);
  assert(Math.abs(passive.rows.at(-1).gross - (10000 + q * 20)) < 1e-8);
  assert.equal(passive.roundTrips, 1);
  assert.equal(M.passiveMarks(days, 100, 0, .1, .02).rows.at(-1).net, 10000);
  assert.throws(() => M.passiveMarks(days, 100, 1.1, .1, .02));
  assert.throws(() => M.sizing(training.map(r => ({...r, price: 100})), 365 * M.DAY), /Zero BTC/);
  const stats = M.performance(passive.rows);
  assert(Math.abs(stats.netPct - (expectedNet / 10000 - 1) * 100) < 1e-8);
  assert.throws(() => M.performance([passive.rows[0]]));
  return {passed: true, checks: ['prior-close fill boundary', 'independent entry fee/mark arithmetic',
    'legacy terminal timestamp treatment', 'overlap refusal', '365 strictly past daily returns',
    'future calibration refusal', 'exposure cap', 'zero-volatility refusal', 'independent passive cash/fee/slippage accounting',
    'cash baseline', 'common daily mark performance']};
}
module.exports = {run};
if (require.main === module) console.log(JSON.stringify(run()));
