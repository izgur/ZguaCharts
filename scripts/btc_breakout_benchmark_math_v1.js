'use strict';
const DAY = 86400;
function deviation(values) {
  if (values.length < 2 || !values.every(Number.isFinite)) throw Error('Insufficient finite volatility observations');
  const mean = values.reduce((s, x) => s + x, 0) / values.length;
  return Math.sqrt(values.reduce((s, x) => s + (x - mean) ** 2, 0) / (values.length - 1));
}
function strategyMark(trades, time, price, end) {
  if (!(price > 0) || !Number.isFinite(price)) throw Error('Invalid mark price');
  let gross = 10000, fees = 0, net = 10000, active = 0;
  for (const t of trades) {
    if (t.entryFillTime >= time) continue;
    // The legacy terminal trade is timestamped at the last signal open but uses its close.
    const settled = /End of data/.test(t.exitReason) ? time >= end : t.exitFillTime < time;
    if (settled) { gross += t.grossPnl; fees += t.feePaid; net += t.netPnl; }
    else {
      if (++active > 1 || t.side !== 'long') throw Error('Unexpected overlapping/short position');
      const entryFee = t.entryFillPrice * t.size * t.takerFeePct / 100;
      gross += (price - t.entryFillPrice / (1 + t.slippageBps / 10000)) * t.size;
      fees += entryFee; net += (price - t.entryFillPrice) * t.size - entryFee;
    }
  }
  if (!(net > 0)) throw Error('Nonpositive reconstructed equity');
  return {time, price, gross, feesOnly: gross - fees, net};
}
function sizing(training, boundary) {
  if (training.length !== 366 || training[0].time !== boundary - 365 * DAY || training.at(-1).time !== boundary ||
      training.some((r, i) => i && r.time - training[i - 1].time !== DAY)) throw Error('Expected exactly one prior UTC year of daily marks');
  const strategy = [], btc = [];
  for (let i = 1; i < training.length; i++) {
    const a = training[i - 1], b = training[i];
    if (!(a.net > 0 && b.net > 0 && a.price > 0 && b.price > 0)) throw Error('Invalid training level');
    strategy.push(b.net / a.net - 1); btc.push(b.price / a.price - 1);
  }
  const strategyDailyVolatility = deviation(strategy), btcDailyVolatility = deviation(btc);
  if (!(btcDailyVolatility > 0)) throw Error('Zero BTC training volatility');
  return {fraction: Math.min(1, strategyDailyVolatility / btcDailyVolatility),
    strategyDailyVolatility, btcDailyVolatility, dailyReturns: 365, lastObservation: boundary};
}
function passiveMarks(days, open, fraction, feePct, slipPct) {
  if (!days.length || !(open > 0) || fraction < 0 || fraction > 1 || ![open, fraction, feePct, slipPct].every(Number.isFinite) || feePct < 0 || slipPct < 0 || slipPct >= 100) throw Error('Unsafe passive allocation');
  const fee = feePct / 100, slip = slipPct / 100;
  const qty = fraction * 10000 / (open * (1 + slip) * (1 + fee));
  const entry = open * (1 + slip), entryFee = qty * entry * fee;
  const rows = [{time: days[0].time, gross: 10000, feesOnly: 10000, net: 10000}];
  for (let i = 1; i < days.length; i++) {
    const d = days[i], terminal = i === days.length - 1;
    const exit = terminal ? d.price * (1 - slip) : d.price;
    const gross = 10000 + qty * (d.price - open);
    const fees = entryFee + (terminal ? qty * exit * fee : 0);
    const slippage = qty * (entry - open + (terminal ? d.price - exit : 0));
    rows.push({time: d.time, gross, feesOnly: gross - fees, net: gross - fees - slippage});
  }
  return {rows, quantity: qty, fraction, roundTrips: qty > 0 ? 1 : 0};
}
function performance(rows) {
  if (rows.length < 2 || !(rows[0].net > 0)) throw Error('Insufficient audit marks');
  let peak = rows[0].net, drawdown = 0;
  for (const r of rows) {
    if (!(r.net > 0) || ![r.gross, r.feesOnly, r.net].every(Number.isFinite)) throw Error('Invalid performance mark');
    peak = Math.max(peak, r.net); drawdown = Math.max(drawdown, 100 * (peak - r.net) / peak);
  }
  const first = rows[0], last = rows.at(-1), returns = rows.slice(1).map((r, i) => r.net / rows[i].net - 1);
  return {grossPct: 100 * (last.gross - first.gross) / first.net,
    feesOnlyPct: 100 * (last.feesOnly - first.feesOnly) / first.net,
    netPct: 100 * (last.net / first.net - 1), dailyCloseDrawdownPct: drawdown,
    dailyNetVolatility: deviation(returns), observations: returns.length};
}
module.exports = {DAY, deviation, strategyMark, sizing, passiveMarks, performance};
