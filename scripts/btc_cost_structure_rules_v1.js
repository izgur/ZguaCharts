function enrich(bars) {
  const out = []; let atr = null, ema50 = null, ema200 = null;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i], prior = bars.slice(Math.max(0, i - 20), i);
    const tr = i ? Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close)) : b.high - b.low;
    atr = atr === null ? tr : atr + (tr - atr) * 2 / 15;
    ema50 = ema50 === null ? b.close : ema50 + (b.close - ema50) * 2 / 51;
    ema200 = ema200 === null ? b.close : ema200 + (b.close - ema200) * 2 / 201;
    out.push({ ...b, atr14: atr, priorHigh20: prior.length === 20 ? Math.max(...prior.map(r => r.high)) : null,
      priorLow20: prior.length === 20 ? Math.min(...prior.map(r => r.low)) : null,
      regime: ema50 > ema200 ? 'up' : ema50 < ema200 ? 'down' : 'flat' });
  }
  return out;
}
function reclaim(b) {
  return Number.isFinite(b.priorLow20) && b.atr14 > 0 && b.low < b.priorLow20 && b.close > b.priorLow20 && b.close > b.open;
}
function room(b, roundTripCostBps) {
  const structureRoomBps = (b.priorHigh20 / b.close - 1) * 10000;
  const volatilityScaleBps = 2 * b.atr14 / b.close * 10000;
  return { structureRoomBps, volatilityScaleBps, requiredBps: 2 * roundTripCostBps,
    pass: Number.isFinite(structureRoomBps) && structureRoomBps >= 2 * roundTripCostBps && volatilityScaleBps >= 2 * roundTripCostBps };
}
function priceResponse(row) {
  if (!(row.takerImbalance >= .5)) return null;
  return row.priceMomentumBps > 0 ? 'buy-pressure-price-rising' : 'buy-pressure-price-not-rising';
}
function relativeThreshold(features, decision, { lookbackMs = 48 * 3600000, minimum = 96, percentile = .9 } = {}) {
  const prior = features.filter(r => r.decisionTime < decision && r.decisionTime >= decision - lookbackMs && Number.isFinite(r.takerImbalance));
  if (prior.length < minimum || decision - Math.min(...prior.map(r => r.decisionTime)) < 24 * 3600000) return { ready: false, samples: prior.length, threshold: null };
  const values = prior.map(r => r.takerImbalance).sort((a, b) => a - b);
  return { ready: true, samples: prior.length, threshold: Math.max(0, values[Math.floor(percentile * (values.length - 1))]),
    earliestReference: Math.min(...prior.map(r => r.decisionTime)), latestReference: Math.max(...prior.map(r => r.decisionTime)) };
}
module.exports = { enrich, reclaim, room, priceResponse, relativeThreshold };
