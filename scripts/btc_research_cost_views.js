const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const PROFILES = Object.freeze({
  spot: { market: 'spot', takerFeePct: .1, makerFeePct: .1 },
  perpetual: { market: 'linear-perpetual', takerFeePct: .055, makerFeePct: .02 }
});
const SOURCES = [
  'https://www.bybit.com/en/help-center/article/Trading-Fee-Structure',
  'https://www.bybit.eu/en-EU/help-center/article/Bybit-Spot-Fees-Explained'
];
function spotNet(entry, exit, feePct, slippageBps) {
  if (![entry, exit, feePct, slippageBps].every(Number.isFinite) || entry <= 0 || exit <= 0 || feePct < 0 || feePct >= 100 || slippageBps < 0 || slippageBps >= 10000) throw Error('Invalid execution inputs');
  const f = feePct / 100, s = slippageBps / 10000;
  return (exit * (1 - s) * (1 - f) / (entry * (1 + s) * (1 + f)) - 1) * 10000;
}
function spotViews(entry, exit) {
  return {
    grossBps: spotNet(entry, exit, 0, 0),
    bybitFeesOnlyBps: spotNet(entry, exit, .1, 0),
    netBps: spotNet(entry, exit, .1, 2),
    euNetBps: spotNet(entry, exit, .25, 2),
    doubleCostNetBps: spotNet(entry, exit, .2, 4)
  };
}
function summarize(rows) {
  return { count: rows.length, days: new Set(rows.map(r => r.day)).size,
    ...Object.fromEntries(['grossBps', 'bybitFeesOnlyBps', 'netBps', 'euNetBps', 'doubleCostNetBps'].map(key => [key, mean(rows.map(r => r[key]))])) };
}
module.exports = { PROFILES, SOURCES, spotNet, spotViews, summarize };
