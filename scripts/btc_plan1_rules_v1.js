'use strict';
const SPECS = Object.freeze([
  {id: 'Btc4hPlan1BreakoutControlV1', family: 'breakout', control: true},
  {id: 'Btc4hPlan1CompressionBreakoutV1', family: 'breakout', compressionBars: 126},
  {id: 'Btc4hPlan1Momentum7dV1', family: 'momentum', lookback: 42},
  {id: 'Btc4hPlan1Momentum28dV1', family: 'momentum', lookback: 168},
  {id: 'Btc4hPlan1Momentum84dV1', family: 'momentum', lookback: 504},
  {id: 'Btc4hPlan1TrendControlV1', family: 'trend', control: true}
].map(Object.freeze));
function median(a) {
  const b = a.slice().sort((x, y) => x - y), n = b.length;
  return n ? (b[Math.floor((n - 1) / 2)] + b[Math.floor(n / 2)]) / 2 : null;
}
function condition(frame, i, spec) {
  const b = frame[i];
  if (spec.lookback) return i >= spec.lookback && frame[i - spec.lookback].close > 0 && b.close > frame[i - spec.lookback].close;
  if (spec.family === 'trend') {
    const a = frame[i - 1];
    return !!a && b.ema50 > b.ema200 && a.close <= a.ema20 && b.close > b.ema20;
  }
  if (!(Number.isFinite(b.priorHigh20) && b.close > b.priorHigh20)) return false;
  if (!spec.compressionBars) return true;
  // The breakout candle is excluded from the setup and its reference distribution.
  if (i < spec.compressionBars + 2) return false;
  const prior = frame[i - 1], history = frame.slice(i - spec.compressionBars - 1, i - 1);
  const ratios = history.map(x => x.atr14 / x.close);
  return ratios.length === spec.compressionBars && ratios.every(Number.isFinite) &&
    Number.isFinite(prior.atr14) && prior.close > 0 && prior.atr14 / prior.close <= median(ratios);
}
function create(parent) {
  const names = SPECS.map(s => s.id);
  const candidates = () => SPECS.map(spec => ({id: spec.id, strategy: spec.id, spec,
    params: {...parent.defaults(), atrMultiplier: 2.2, initialStopAtrMultiplier: 2.2,
      takeProfitAtr: 5.5, setupProfile: 'baseline', maxHoldBars: 48, minHoldBars: 2}}));
  function entry(frame, i, state, params) {
    const spec = SPECS.find(s => s.id === params.strategyName);
    if (!spec) return parent.entry(frame, i, state, params);
    const blockers = [];
    if (i < 600 || !frame[i] || !(frame[i].atr14 > 0) || !Number.isFinite(frame[i].ema200)) blockers.push('warmupMissing');
    if (state.position || state.pendingEntry) blockers.push('alreadyInPosition');
    if (state.cooldown > 0) blockers.push('cooldownBlocked');
    if (!blockers.length && !condition(frame, i, spec)) blockers.push('plan1ConditionFailed');
    return {passed: !blockers.length, side: 'long', blockers};
  }
  function exit(frame, i, position, params) {
    const spec = SPECS.find(s => s.id === params.strategyName);
    if (!spec) return parent.exit(frame, i, position, params);
    const strategyName = spec.family === 'trend' ? 'Btc4hSimpleTrendBaselineV1' : 'Btc4hSimpleBreakoutBaselineV1';
    return parent.exit(frame, i, position, {...params, strategyName});
  }
  return {...parent, names: [...parent.names, ...names], candidates,
    isStrategy: name => names.includes(name) || parent.isStrategy(name), entry, exit};
}
module.exports = {SPECS, median, condition, create};
