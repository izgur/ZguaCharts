'use strict';
const CONTROL = 'Btc4hPlan1BreakoutControlV1', CANDIDATE = 'Btc4hBreakoutNoTimeCapV1';
function create(parent) {
  const control = parent.candidates().find(c => c.id === CONTROL);
  if (!control) throw Error('Missing unchanged breakout control');
  return {...parent, names: [...parent.names, CANDIDATE],
    isStrategy: name => name === CANDIDATE || parent.isStrategy(name),
    candidates: () => [...parent.candidates(), {...control, id: CANDIDATE, strategy: CANDIDATE,
      spec: {id: CANDIDATE, family: 'breakout', timeCapRemoved: true}, params: {...control.params}}],
    entry: (frame, i, state, params) => parent.entry(frame, i, state,
      params.strategyName === CANDIDATE ? {...params, strategyName: CONTROL} : params),
    exit: (frame, i, position, params) => parent.exit(frame, i, position,
      params.strategyName === CANDIDATE ? {...params, strategyName: CONTROL, maxHoldBars: Number.MAX_SAFE_INTEGER} : params)};
}
module.exports = {CONTROL, CANDIDATE, create};
