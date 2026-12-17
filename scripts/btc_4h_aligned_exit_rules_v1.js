'use strict';
const CONTROL = 'Btc4hPlan1Momentum28dV1', CANDIDATE = 'Btc4hMomentum28dAlignedExitV1';
function create(parent) {
  const control = parent.candidates().find(c => c.id === CONTROL);
  if (!control) throw Error('Missing unchanged 28d momentum control');
  function exit(frame, i, position, params) {
    if (params.strategyName !== CANDIDATE) return parent.exit(frame, i, position, params);
    const held = i - position.entryIndex, b = frame[i];
    if (!b || !Number.isFinite(b.close)) throw Error('Invalid closed exit signal');
    if (held >= params.maxHoldBars) return {price: b.close, reason: 'BTC 4h baseline time stop', kind: 'close-signal'};
    if (held < params.minHoldBars) return null;
    const past = frame[i - 168];
    if (!past || !Number.isFinite(past.close) || past.close <= 0) throw Error('Missing past-only 28d exit feature');
    return b.close <= past.close ? {price: b.close, reason: 'BTC 4h nonpositive 28d momentum exit', kind: 'close-signal'} : null;
  }
  return {...parent, names: [...parent.names, CANDIDATE],
    isStrategy: name => name === CANDIDATE || parent.isStrategy(name),
    candidates: () => [...parent.candidates(), {...control, id: CANDIDATE, strategy: CANDIDATE,
      spec: {id: CANDIDATE, family: 'momentum', lookback: 168, alignedExit: true}, params: {...control.params}}],
    entry: (frame, i, state, params) => parent.entry(frame, i, state,
      params.strategyName === CANDIDATE ? {...params, strategyName: CONTROL} : params), exit};
}
module.exports = {CONTROL, CANDIDATE, create};
