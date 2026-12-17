'use strict';
function equity(state, price) { return state.cash + state.quantity * price; }
function execute(state, delta, price, feePct, slipPct, time, reason) {
  if (![delta, price, feePct, slipPct].every(Number.isFinite) || !(price > 0) || feePct < 0 || slipPct < 0 || slipPct >= 100) throw Error('Invalid modeled trade');
  if (Math.abs(delta) < 1e-12) return null;
  const fill = price * (1 + Math.sign(delta) * slipPct / 100);
  const fees = Math.abs(delta) * fill * feePct / 100, slip = Math.abs(delta) * price * slipPct / 100;
  state.cash -= delta * fill + fees; state.quantity += delta;
  state.fees += fees; state.slippage += slip;
  if (state.cash < -1e-7 || state.quantity < -1e-10) throw Error('Cash/long-only limit breached');
  state.cash = Math.max(0, state.cash); state.quantity = Math.max(0, state.quantity);
  return {time, reason, side: delta > 0 ? 'buy' : 'sell', quantity: Math.abs(delta), rawPrice: price, fillPrice: fill,
    feeCurrency: fees, slippageCurrency: slip, postTradeEquity: equity(state, price),
    postTradeWeight: state.quantity * price / equity(state, price)};
}
function rebalance(state, price, target, feePct, slipPct, time) {
  if (!Number.isFinite(target) || target < 0 || target > 1) throw Error('Unsafe target');
  const e = equity(state, price), gap = target * e - state.quantity * price;
  if (!(e > 0)) throw Error('Nonpositive equity');
  const fee = feePct / 100, slip = slipPct / 100;
  const rate = gap >= 0 ? slip + fee * (1 + slip) : slip + fee * (1 - slip);
  const denominator = price * (1 + (gap >= 0 ? target : -target) * rate);
  if (!(denominator > 0)) throw Error('Unsafe post-cost sizing');
  const delta = gap / denominator;
  const trade = execute(state, delta, price, feePct, slipPct, time, 'monthly-target');
  if (trade && Math.abs(trade.postTradeWeight - target) > 1e-10) throw Error('Target accounting mismatch');
  return trade;
}
function mark(state, day) {
  const net = equity(state, day.price);
  return {time: day.time, price: day.price, net, gross: net + state.fees + state.slippage,
    feesOnly: net + state.slippage, btcWeight: state.quantity * day.price / net};
}
function monthly(days, opens, target, feePct = .1, slipPct = .02) {
  if (days.length < 2 || days.some((d, i) => !Number.isFinite(d.time) || !(d.price > 0) || !Number.isFinite(d.price) ||
      d.time % 86400 || (i && d.time !== days[i - 1].time + 86400))) throw Error('Noncontiguous daily marks');
  const startDate = new Date(days[0].time * 1000);
  if (startDate.getUTCDate() !== 1) throw Error('Evaluation must begin on a month boundary');
  const state = {cash: 10000, quantity: 0, fees: 0, slippage: 0}, rows = [], trades = [];
  let scheduledRebalances = 0;
  for (let i = 0; i < days.length; i++) {
    const day = days[i], terminal = i === days.length - 1;
    if (terminal) {
      const trade = execute(state, -state.quantity, day.price, feePct, slipPct, day.time, 'terminal-liquidation');
      if (trade) trades.push(trade);
    }
    // A midnight mark precedes trades at that new month's open, except terminal liquidation.
    rows.push(mark(state, day));
    if (!terminal && new Date(day.time * 1000).getUTCDate() === 1) {
      const open = opens.get(day.time);
      if (!(open > 0) || !Number.isFinite(open)) throw Error('Missing monthly open');
      scheduledRebalances++;
      const trade = rebalance(state, open, target, feePct, slipPct, day.time);
      if (trade) trades.push(trade);
    }
  }
  const end = rows.at(-1);
  if (Math.abs(end.gross - end.net - state.fees - state.slippage) > 1e-7 || state.quantity !== 0) throw Error('Terminal reconciliation failed');
  return {rows, trades, scheduledRebalances, feesCurrency: state.fees, slippageCurrency: state.slippage};
}
function exposure(values) {
  if (!values.length || !values.every(v => Number.isFinite(v) && v >= 0 && v <= 1.00000001)) throw Error('Invalid exposure');
  return {dailySamples: values.length, meanPct: values.reduce((a, b) => a + b, 0) / values.length * 100,
    minimumPct: Math.min(...values) * 100, maximumPct: Math.max(...values) * 100,
    note: 'Midnight pretrade samples excluding initial/terminal marks, not full intraday or risk-matched exposure.'};
}
module.exports = {equity, execute, rebalance, monthly, exposure};
