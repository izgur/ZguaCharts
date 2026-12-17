'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), R = require('../scripts/btc_4h_time_cap_rules_v1');
function units() {
  const fixed = require('../reports/research-campaigns/btc-plan1-4h-v1/engine/core/strategies/btcFixedBaselines');
  const inherited = {names: [], defaults: () => ({maxHoldBars: 48, minHoldBars: 2, takeProfitAtr: 5.5}), candidates: () => [], isStrategy: () => false};
  const baseline = fixed.create(inherited, '4h');
  const parent = {...baseline, names: [R.CONTROL], candidates: () => [{id: R.CONTROL, strategy: R.CONTROL, params: inherited.defaults()}],
    entry(frame, i, state, params) { assert.equal(params.strategyName, R.CONTROL); return {passed: true}; },
    exit(frame, i, pos, params) { return baseline.exit(frame, i, pos, {...params, strategyName: 'Btc4hSimpleBreakoutBaselineV1'}); }};
  const rule = R.create(parent), params = {...inherited.defaults(), strategyName: R.CANDIDATE};
  const frame = Array.from({length: 110}, (_, i) => ({time: i * 14400, close: 101, priorLow20: 99})), pos = {entryIndex: 0};
  assert.equal(rule.exit(frame, 48, pos, {...params, strategyName: R.CONTROL}).reason, 'BTC 4h baseline time stop');
  assert.equal(rule.exit(frame, 48, pos, params), null);
  assert.equal(rule.exit(frame, 100, pos, params), null);
  frame[48].close = 98; assert.equal(rule.exit(frame, 48, pos, params).reason, 'BTC 4h baseline Donchian20 exit');
  frame[1].close = 98; assert.equal(rule.exit(frame, 1, pos, params), null);
  assert.deepEqual(rule.candidates().at(-1).params, parent.candidates()[0].params);
  rule.entry(frame, 48, {}, params);
  const prefix = frame.slice(0, 49); frame[49].close = 1e6;
  assert.deepEqual(rule.exit(prefix, 48, pos, params), rule.exit(frame, 48, pos, params));
  assert.throws(() => R.create({...parent, candidates: () => []}), /Missing/);
  return {passed: true, fixtureOnly: true, cases: ['control48-bar exit retained', 'candidate time cap absent beyond48 and100 bars',
    'channel exit and minimum hold preserved', 'all risk/target/trailing parameters unchanged', 'entry delegates unchanged', 'prefix causal', 'missing control refused']};
}
module.exports = {units};
if (require.main === module) console.log(JSON.stringify(units()));
