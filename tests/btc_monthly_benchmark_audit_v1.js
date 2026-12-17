'use strict';
const assert = require('node:assert/strict');
const M = require('../scripts/btc_monthly_benchmark_math_v1');
function run() {
  require('./btc_breakout_benchmark_audit_v1').run();
  const state = {cash: 10000, quantity: 0, fees: 0, slippage: 0};
  const buy = M.rebalance(state, 100, .1, .1, .02, 0);
  const q = 1000 / (100 * (1 + .1 * (.0002 + .001 * 1.0002)));
  assert(Math.abs(state.quantity - q) < 1e-12);
  assert(Math.abs(state.cash - (10000 - q * 100.02 * 1.001)) < 1e-8);
  assert(Math.abs(buy.postTradeWeight - .1) < 1e-12);
  const quantityBefore = state.quantity, cashBefore = state.cash, pre = cashBefore + quantityBefore * 200;
  const expectedSell = (quantityBefore * 200 - .1 * pre) / (200 * (1 - .1 * (.0002 + .001 * .9998)));
  const sell = M.rebalance(state, 200, .1, .1, .02, 1);
  assert.equal(sell.side, 'sell');
  assert(Math.abs(sell.quantity - expectedSell) < 1e-12);
  assert(Math.abs(state.cash - (cashBefore + expectedSell * 199.96 * .999)) < 1e-8);
  const all = {cash: 10000, quantity: 0, fees: 0, slippage: 0};
  M.rebalance(all, 100, 1, .1, .02, 0); assert(all.cash < 1e-7);
  assert.throws(() => M.rebalance(all, 100, 1.1, .1, .02, 0));
  const start = Date.UTC(2023, 0, 1) / 1000;
  const days = Array.from({length: 61}, (_, i) => ({time: start + i * 86400, price: 100 + i}));
  const opens = new Map(days.map(d => [d.time, d.price]));
  const result = M.monthly(days, opens, .1);
  assert.equal(result.scheduledRebalances, 3);
  assert.equal(result.trades.at(-1).reason, 'terminal-liquidation');
  assert(result.trades.filter(t => t.reason === 'monthly-target').every(t => Math.abs(t.postTradeWeight - .1) < 1e-10));
  assert.equal(result.rows[0].net, 10000);
  const end = result.rows.at(-1);
  assert(Math.abs(end.gross - end.net - result.feesCurrency - result.slippageCurrency) < 1e-8);
  const prefix = M.monthly(days.slice(0, 40), opens, .1);
  assert.deepEqual(prefix.trades.slice(0, -1), result.trades.filter(t => t.reason === 'monthly-target' && t.time < days[39].time));
  assert.deepEqual(prefix.rows.slice(0, -1), result.rows.slice(0, 39));
  assert(M.monthly(days, opens, 0).rows.every(r => r.net === 10000));
  assert.throws(() => M.monthly(days, new Map(), .1), /Missing monthly/);
  assert.throws(() => M.monthly(days.filter((_, i) => i !== 10), opens, .1), /Noncontiguous/);
  return {passed: true, checks: ['inherited original audit arithmetic/causality', 'independent after-cost buy sizing',
    'independent after-cost sell sizing', 'cash cap', 'fixed month schedule', 'terminal liquidation',
    'gross/fee/slippage reconciliation', 'future append invariance before terminal', 'cash baseline', 'missing input refusal']};
}
module.exports = {run};
if (require.main === module) console.log(JSON.stringify(run()));
