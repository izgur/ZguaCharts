'use strict';
const assert = require('node:assert/strict'), R = require('../scripts/btc_4h_aligned_exit_rules_v1');
function units() {
  let entryName;
  const parent = {names: [R.CONTROL], isStrategy: n => n === R.CONTROL,
    candidates: () => [{id: R.CONTROL, strategy: R.CONTROL, params: {minHoldBars: 2, maxHoldBars: 48, takeProfitAtr: 5.5}}],
    entry(f, i, s, p) { entryName = p.strategyName; return {passed: true, side: 'long', blockers: []}; },
    exit() { return {price: 99, reason: 'unchanged-parent'}; }};
  const rule = R.create(parent), params = {...parent.candidates()[0].params, strategyName: R.CANDIDATE};
  const frame = Array.from({length: 220}, (_, i) => ({time: i * 14400, close: 100}));
  frame[200].close = 101; const pos = {entryIndex: 190};
  assert.equal(rule.exit(frame, 200, pos, params), null);
  frame[200].close = 100; assert.equal(rule.exit(frame, 200, pos, params).kind, 'close-signal');
  assert.equal(rule.exit(frame, 200, {entryIndex: 199}, params), null);
  frame[200].close = 101;
  assert.equal(rule.exit(frame, 200, {entryIndex: 150}, params).reason, 'BTC 4h baseline time stop');
  assert.equal(rule.exit(frame, 200, pos, {...params, strategyName: R.CONTROL}).reason, 'unchanged-parent');
  rule.entry(frame, 200, {}, params); assert.equal(entryName, R.CONTROL);
  assert.deepEqual(rule.candidates().at(-1).params, parent.candidates()[0].params);
  const prefix = frame.slice(0, 201); frame[201].close = 1000000;
  assert.deepEqual(rule.exit(prefix, 200, pos, params), rule.exit(frame, 200, pos, params));
  const missing = prefix.slice(); missing[32] = undefined;
  assert.throws(() => rule.exit(missing, 200, pos, params), /past-only/);
  return {passed: true, fixtureOnly: true, cases: ['one changed close-signal exit', 'equality exits', 'min/max hold retained',
    'control delegated unchanged', 'entries unchanged', 'risk and protective parameters unchanged', 'prefix causality', 'missing feature refused']};
}
module.exports = {units};
if (require.main === module) console.log(JSON.stringify(units()));
