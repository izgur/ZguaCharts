'use strict';
const CONTROL = 'Btc4hPlan1Momentum28dV1';
const CANDIDATE = 'Btc4hMomentum28dSingleEpisodeV1';
const LOOKBACK = 168;
function positive(frame, i) {
  const current = frame[i], past = frame[i - LOOKBACK];
  return !!current && !!past && Number.isFinite(current.close) && Number.isFinite(past.close) &&
    past.close > 0 && current.close > past.close;
}
function episodeStart(frame, i) {
  if (!positive(frame, i)) return null;
  let start = i;
  while (start > LOOKBACK && positive(frame, start - 1)) start--;
  return frame[start].time;
}
function usedEpisode(frame, i, trades) {
  const start = episodeStart(frame, i);
  if (start === null) return false;
  if (!Array.isArray(trades)) throw Error('Episode rule requires saved trade history');
  return trades.some(t => {
    if (!Number.isFinite(t.entrySignalTime)) throw Error('Missing episode trade identity');
    return t.entrySignalTime >= start && t.entrySignalTime <= frame[i].time;
  });
}
function create(parent) {
  const control = parent.candidates().find(s => s.id === CONTROL);
  if (!control) throw Error('Missing fixed momentum28d control');
  function entry(frame, i, state, params) {
    if (params.strategyName !== CANDIDATE) return parent.entry(frame, i, state, params);
    const base = parent.entry(frame, i, state, {...params, strategyName: CONTROL});
    if (!base.passed) return base;
    return usedEpisode(frame, i, state.trades) ? {...base, passed: false,
      blockers: [...base.blockers, 'positiveMomentumEpisodeAlreadyTraded']} : base;
  }
  return {...parent, names: [...parent.names, CANDIDATE],
    isStrategy: name => name === CANDIDATE || parent.isStrategy(name),
    candidates: () => [control, {...control, id: CANDIDATE, strategy: CANDIDATE,
      spec: {id: CANDIDATE, family: 'momentum', lookback: LOOKBACK, singleEpisode: true}, params: {...control.params}}],
    entry,
    exit: (frame, i, position, params) => parent.exit(frame, i, position,
      params.strategyName === CANDIDATE ? {...params, strategyName: CONTROL} : params)};
}
module.exports = {CONTROL, CANDIDATE, LOOKBACK, positive, episodeStart, usedEpisode, create};
