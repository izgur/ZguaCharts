'use strict';
const assert = require('node:assert/strict'), R = require('../scripts/btc_4h_research_pilot_rules_v1'), S = require('../scripts/btc_4h_research_pilot_statistics_v1');
function units() {
  const f = Array.from({length: 205}, (_, i) => ({time: i * 14400, open: 99, high: 102, low: 98, close: i < 100 ? 95 : 101, volume: 10, ema20: 100, atr14: 1, priorHigh20: 100}));
  assert(R.condition(f, 200, R.SPECS[0]));
  assert(!R.condition([...f.slice(0, 200), {...f[200], high: 101, low: 101}], 200, R.SPECS[0]));
  assert(R.condition(f, 200, R.SPECS[1])); assert(R.condition(f, 200, R.SPECS[2]));
  assert(R.condition(f, 200, R.SPECS[3])); assert(R.condition(f, 200, R.SPECS[4]));
  const low = f.map(r => ({...r})); low[200].volume = 9; assert(!R.condition(low, 200, R.SPECS[4]));
  const priorZero = f.map(r => ({...r, volume: 0})); assert(!R.condition(priorZero, 200, R.SPECS[4]));
  const control = id => ({id, strategy: id, params: {maxHoldBars: 48, riskPct: .0025, takeProfitAtr: 5.5}});
  const bases = [control(R.BREAKOUT), control(R.MOMENTUM)]; let entryName, exitName;
  const parent = {names: bases.map(b => b.id), candidates: () => bases, isStrategy: n => bases.some(b => b.id === n),
    entry(a, i, state, p) { entryName = p.strategyName; return {passed: !state.blocked, blockers: [], side: 'long'}; },
    exit(a, i, pos, p) { exitName = p.strategyName; return {reason: 'unchanged'}; }};
  const rules = R.create(parent);
  for (const spec of R.SPECS) {
    const c = rules.candidates().find(c => c.id === spec.id), p = {...c.params, strategyName: spec.id};
    assert.deepEqual(c.params, bases.find(b => b.id === spec.control).params);
    rules.entry(f, 200, {}, p); assert.equal(entryName, spec.control);
    assert.equal(rules.entry(f, 200, {blocked: true}, p).passed, false);
    rules.exit(f, 200, {}, p); assert.equal(exitName, spec.control);
    const prefix = f.slice(0, 201), changed = [...prefix, {...f[201], volume: 1e9, close: 1e9}];
    assert.equal(R.condition(prefix, 200, spec), R.condition(changed, 200, spec));
  }
  const x = S.paired([], []); assert.equal(x.alpha, .05 / 40); assert.equal(x.incremental.lowerPct, 0);
  assert.deepEqual(x, S.paired([], [])); assert.throws(() => S.paired([{time: 0, net: 1}], []), /Forbidden/);
  const {sessionDecision} = require('../scripts/btc_4h_research_pilot_v1'), now = Date.parse('2026-11-24T12:00:00Z');
  assert.equal(sessionDecision([], now), 'step');
  assert.equal(sessionDecision([{utcDay: '2026-11-24'}], now), 'reuse');
  assert.equal(sessionDecision([{utcDay: '2026-11-24'}], now + 86400000), 'step');
  assert.equal(sessionDecision(Array(5).fill({}), now), 'finish');
  assert.equal(sessionDecision([], Date.parse('2026-11-29T23:00:00Z')), 'finish');
  assert.throws(() => sessionDecision(Array(6).fill({}), now), /state/);
  return {passed: true, fixtureOnly: true, checks: ['five fixed mechanisms', 'boundary/zero-volume refusal', 'unchanged parent blockers',
    'identical risk/protective parameters', 'unchanged exits', 'causal prefix', 'pilot-wide alpha', 'deterministic paired bounds', 'date firewall', 'daily reuse', 'queue cap', 'hard deadline']};
}
module.exports = {units};
if (require.main === module) console.log(JSON.stringify(units()));
