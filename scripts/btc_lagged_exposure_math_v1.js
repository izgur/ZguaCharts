'use strict';
const Trading = require('./btc_monthly_benchmark_math_v1');
const DAY = 86400;
function sourceExposure(trades, time, price, netEquity, end) {
  if (![time, price, netEquity, end].every(Number.isFinite) || !(price > 0 && netEquity > 0)) throw Error('Invalid exposure mark');
  const active = trades.filter(t => t.entryFillTime < time &&
    (/End of data/.test(t.exitReason) ? time < end : t.exitFillTime >= time));
  if (active.length > 1) throw Error('Overlapping exposure');
  const weight = active.length ? active[0].size * price / netEquity : 0;
  if (!Number.isFinite(weight) || weight < 0) throw Error('Invalid source exposure');
  return {time, weight, cappedWeight: Math.min(1, weight)};
}
function simulate(days, opens, exposures, feePct = .1, slipPct = .02) {
  if (days.length < 2 || days.some((d, i) => !Number.isFinite(d.time) || d.time % DAY ||
      !Number.isFinite(d.price) || !(d.price > 0) || (i && d.time !== days[i - 1].time + DAY))) throw Error('Noncontiguous daily marks');
  const state = {cash: 10000, quantity: 0, fees: 0, slippage: 0}, rows = [], trades = [], decisions = [];
  for (let i = 0; i < days.length; i++) {
    const day = days[i], terminal = i === days.length - 1;
    if (terminal) {
      const trade = Trading.execute(state, -state.quantity, day.price, feePct, slipPct, day.time, 'terminal-liquidation');
      if (trade) trades.push(trade);
    }
    const net = Trading.equity(state, day.price);
    rows.push({time: day.time, price: day.price, net, gross: net + state.fees + state.slippage,
      feesOnly: net + state.slippage, btcWeight: state.quantity * day.price / net});
    if (terminal) continue;
    const sourceTime = day.time - DAY, observed = exposures.get(sourceTime), open = opens.get(day.time);
    if (!observed || observed.time !== sourceTime || !Number.isFinite(observed.weight) || observed.weight < 0) throw Error('Missing lagged exposure');
    if (!(open > 0) || !Number.isFinite(open)) throw Error('Missing daily open');
    const target = Math.min(1, observed.weight);
    decisions.push({time: day.time, sourceTime, observedWeight: observed.weight, targetWeight: target});
    const trade = Trading.rebalance(state, open, target, feePct, slipPct, day.time);
    if (trade) trades.push({...trade, reason: 'lagged-exposure-target', sourceTime, targetWeight: target});
  }
  if (state.quantity !== 0 || Math.abs(rows.at(-1).gross - rows.at(-1).net - state.fees - state.slippage) > 1e-7) throw Error('Terminal reconciliation failed');
  return {rows, trades, decisions, feesCurrency: state.fees, slippageCurrency: state.slippage};
}
module.exports = {DAY, sourceExposure, simulate};
