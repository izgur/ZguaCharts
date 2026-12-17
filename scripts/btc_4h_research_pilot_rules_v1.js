'use strict';
const BREAKOUT = 'Btc4hPlan1BreakoutControlV1', MOMENTUM = 'Btc4hPlan1Momentum28dV1';
const SPECS = Object.freeze([
  {id: 'Btc4hBreakoutUpperQuartileClosePilotV1', control: BREAKOUT, mechanism: 'close-location', definition: 'closed (close-low)/(high-low) >=0.75; zero-range rejected'},
  {id: 'Btc4hConsecutiveBreakoutPilotV1', control: BREAKOUT, mechanism: 'consecutive-breakout', definition: 'current and previous completed candles each close above their own prior20 high'},
  {id: 'Btc4hMomentumPersistencePilotV1', control: MOMENTUM, mechanism: 'momentum-persistence', definition: 'positive168-bar momentum on current and previous two completed candles'},
  {id: 'Btc4hBreakoutExtensionCappedPilotV1', control: BREAKOUT, mechanism: 'extension-cap', definition: 'current close minus EMA20 <=ATR14; no lower bound added'},
  {id: 'Btc4hBreakoutVolumeExpansionPilotV1', control: BREAKOUT, mechanism: 'volume-expansion', definition: 'current completed volume >=arithmetic mean of preceding20 completed volumes, excluding current'}
].map(Object.freeze));
function condition(frame, i, spec) {
  const b = frame[i]; if (!b) throw Error('Missing completed candle');
  switch (spec.mechanism) {
    case 'close-location': return [b.close, b.low, b.high].every(Number.isFinite) && b.high > b.low && (b.close - b.low) / (b.high - b.low) >= .75;
    case 'consecutive-breakout': {
      const a = frame[i - 1]; return !!a && Number.isFinite(a.priorHigh20) && a.close > a.priorHigh20;
    }
    case 'momentum-persistence': return [0, 1, 2].every(k => {
      const a = frame[i - k], past = frame[i - k - 168];
      return !!a && !!past && Number.isFinite(a.close) && Number.isFinite(past.close) && past.close > 0 && a.close > past.close;
    });
    case 'extension-cap': return Number.isFinite(b.ema20) && Number.isFinite(b.atr14) && b.atr14 > 0 && b.close - b.ema20 <= b.atr14;
    case 'volume-expansion': {
      const rows = frame.slice(i - 20, i);
      return i >= 20 && rows.length === 20 && Number.isFinite(b.volume) && b.volume >= 0 &&
        rows.every(r => Number.isFinite(r.volume) && r.volume >= 0) && rows.reduce((s, r) => s + r.volume, 0) > 0 &&
        b.volume >= rows.reduce((s, r) => s + r.volume, 0) / 20;
    }
    default: throw Error('Unregistered pilot mechanism');
  }
}
function create(parent) {
  const bases = parent.candidates();
  for (const spec of SPECS) if (!bases.some(c => c.id === spec.control)) throw Error('Missing pilot control');
  return {...parent, names: [...parent.names, ...SPECS.map(s => s.id)],
    isStrategy: n => SPECS.some(s => s.id === n) || parent.isStrategy(n),
    candidates: () => [...bases, ...SPECS.map(spec => { const c = bases.find(b => b.id === spec.control);
      return {...c, id: spec.id, strategy: spec.id, spec, params: {...c.params}}; })],
    entry(frame, i, state, params) {
      const spec = SPECS.find(s => s.id === params.strategyName); if (!spec) return parent.entry(frame, i, state, params);
      const base = parent.entry(frame, i, state, {...params, strategyName: spec.control});
      return !base.passed || condition(frame, i, spec) ? base : {...base, passed: false, blockers: [...base.blockers, 'fixedPilotEntryFilter']};
    },
    exit: (frame, i, position, params) => {
      const spec = SPECS.find(s => s.id === params.strategyName);
      return parent.exit(frame, i, position, spec ? {...params, strategyName: spec.control} : params);
    }};
}
module.exports = {BREAKOUT, MOMENTUM, SPECS, condition, create};
