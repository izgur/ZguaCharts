'use strict';
const assert = require('node:assert/strict'), M = require('../scripts/btc_4h_trade_diagnostics_math_v1');
function run() {
  assert.equal(M.economics([]).turnoverWeightedNetBps, null);
  const base = {side: 'long', entrySignalTime: 0, entryTime: 14400, entryFillTime: 14400,
    exitTime: 15000, exitFillTime: 15000, entryPrice: 100.02, exitPrice: 101.9796, size: 1,
    grossPnl: 2, feePaid: .2019996, slippagePaid: .0404, netPnl: 1.7576004, notional: 100.02,
    initialStop: 97.8, trailingStop: 97.8, exitReason: 'BTC 4h baseline time stop', trailingActive: false, breakEvenActive: false};
  const signal = {close: 100, ema200: 99, atr14: 1}, entry = {time: 14400, open: 100, high: 101, low: 99},
    mid = {time: 14700, high: 103, low: 98}, exit = {time: 15000, open: 102, high: 1000, low: 1};
  const audit = M.inspect(base, signal, {close: 98}, entry, exit, [entry, mid]);
  assert.deepEqual(audit.errors, []); assert(Math.abs(audit.preExitMfeBps - 300) < 1e-8);
  assert.equal(audit.regime, 'above-ema200/positive-28d');
  assert.throws(() => M.inspect(base, signal, {close: 98}, entry, exit, [entry, exit]), /firewall/);
  assert(M.inspect({...base, feePaid: 1}, signal, {close: 98}, entry, exit, [entry, mid]).errors.includes('saved_cost_identity'));
  assert(M.inspect({...base, entrySignalTime: 14400}, signal, {close: 98}, entry, exit, [entry, mid]).errors.includes('time_alignment'));
  assert(M.inspect(base, signal, {close: 98}, entry, exit, [entry]).errors.includes('incomplete_pre_exit_execution'));
  assert.equal(M.exitKind({...base, exitReason: 'ATR trailing stop (5m check)'}), 'initial-protective-stop');
  assert.equal(M.exitKind({...base, exitReason: 'ATR trailing stop (5m check)', trailingActive: true}), 'activated-protective-stop');
  const e = M.economics([base]); assert.equal(e.count, 1); assert.equal(e.grossCurrency, 2);
  assert(Math.abs(e.feesOnlyCurrency - 1.7980004) < 1e-8);
  assert(M.concentration([base])[0].netPctAfterRemovingWins === 0);
  assert.equal(M.groups([base], () => 'test')[0].key, 'test');
  const terminal = M.inspect({...base, exitReason: 'End of data'}, signal, {close: 98}, entry, {...exit, close: 102}, [entry, mid]);
  assert.deepEqual(terminal.errors, []); assert.equal(terminal.terminalTimestampConvention, true);
  const targetSignal = {...signal, atr14: (102 - base.entryPrice) / 5.5};
  assert.deepEqual(M.inspect({...base, exitReason: 'ATR take profit (5m check)'}, targetSignal, {close: 98}, entry,
    {...exit, open: 101, high: 103, low: 100}, [entry, mid]).errors, []);
  return {passed: true, fixtureOnly: true, cases: ['empty costs unavailable', 'accounting reconstruction', 'causal time alignment',
    'exit-bar excursion exclusion', 'missing bars rejected', 'initial versus trailing labels', 'cost attribution', 'winner removal sensitivity']};
}
module.exports = {run};
if (require.main === module) console.log(JSON.stringify(run()));
