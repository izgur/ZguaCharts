'use strict';
function sum(rows, key) { return rows.reduce((n, r) => n + r[key], 0); }
function economics(rows) {
  const gross = sum(rows, 'grossPnl'), fees = sum(rows, 'feePaid'), slippage = sum(rows, 'slippagePaid');
  const net = sum(rows, 'netPnl'), turnover = sum(rows, 'notional');
  return {count: rows.length, grossCurrency: gross, feesCurrency: fees, slippageCurrency: slippage,
    feesOnlyCurrency: gross - fees, netCurrency: net, entryTurnoverCurrency: turnover,
    grossPctInitialCapital: gross / 100, feesOnlyPctInitialCapital: (gross - fees) / 100, netPctInitialCapital: net / 100,
    turnoverWeightedGrossBps: turnover ? gross / turnover * 10000 : null,
    turnoverWeightedFeesOnlyBps: turnover ? (gross - fees) / turnover * 10000 : null,
    turnoverWeightedNetBps: turnover ? net / turnover * 10000 : null,
    profitableGrossTrades: rows.filter(r => r.grossPnl > 0).length,
    profitableNetTrades: rows.filter(r => r.netPnl > 0).length,
    grossWinnersLostToCosts: rows.filter(r => r.grossPnl > 0 && r.netPnl <= 0).length,
    meanHoldHours: rows.length ? rows.reduce((s, r) => s + (r.exitTime - r.entryTime) / 3600, 0) / rows.length : null};
}
function groups(rows, classify) {
  const buckets = new Map();
  for (const r of rows) { const key = classify(r); if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(r); }
  return [...buckets].sort(([a], [b]) => a.localeCompare(b)).map(([key, trades]) => ({key, ...economics(trades)}));
}
function concentration(rows) {
  const winners = rows.filter(r => r.netPnl > 0).sort((a, b) => b.netPnl - a.netPnl), total = sum(winners, 'netPnl');
  return [1, 5, 10].map(n => { const removed = sum(winners.slice(0, n), 'netPnl');
    return {removedLargestWinners: Math.min(n, winners.length), winnerProfitSharePct: total ? removed / total * 100 : null,
      netPctAfterRemovingWins: (sum(rows, 'netPnl') - removed) / 100,
      note: 'Sensitivity only: retained sizing path, not a rerun or an investable counterfactual.'}; });
}
function exitKind(t) {
  if (/trailing stop/.test(t.exitReason)) return t.trailingActive || t.breakEvenActive ? 'activated-protective-stop' : 'initial-protective-stop';
  return t.exitReason;
}
function regime(signal, lagged) {
  if (!signal || !lagged || !Number.isFinite(signal.ema200)) return 'unavailable';
  return (signal.close >= signal.ema200 ? 'above-ema200' : 'below-ema200') + '/' +
    (signal.close > lagged.close ? 'positive-28d' : 'nonpositive-28d');
}
function inspect(t, signal, lagged, entryBar, exitBar, beforeExit) {
  const rawEntry = t.entryPrice / 1.0002, rawExit = t.exitPrice / .9998;
  const gross = t.size * (rawExit - rawEntry), fees = t.size * (t.entryPrice + t.exitPrice) * .001;
  const slip = t.size * ((t.entryPrice - rawEntry) + (rawExit - t.exitPrice));
  const errors = [];
  if (!entryBar || !exitBar || !signal) errors.push('missing_signal_or_fill_bar');
  if (t.side !== 'long' || t.entryFillTime !== t.entryTime || t.exitFillTime !== t.exitTime ||
      t.entryTime < t.entrySignalTime + 14400 || t.exitTime < t.entryTime || t.entryTime % 300 || t.exitTime % 300) errors.push('time_alignment');
  if (Math.abs(t.grossPnl - t.feePaid - t.slippagePaid - t.netPnl) > .00012) errors.push('saved_cost_identity');
  // Saved size and currency fields are rounded; allow at most one cent reconstruction error.
  if (Math.max(Math.abs(gross - t.grossPnl), Math.abs(fees - t.feePaid), Math.abs(slip - t.slippagePaid)) > .01) errors.push('reconstructed_accounting');
  if (entryBar && Math.abs(entryBar.open - rawEntry) > Math.max(.0001, rawEntry * 1e-8)) errors.push('entry_not_next_open');
  const staticTarget = signal ? t.entryPrice + signal.atr14 * 5.5 : null;
  let staticStopAndTargetSameExitBar = null;
  if (exitBar) {
    staticStopAndTargetSameExitBar = Number.isFinite(staticTarget) && exitBar.low <= t.initialStop && exitBar.high >= staticTarget;
    const reason = t.exitReason;
    const expected = /trailing stop/.test(reason) ? Math.min(exitBar.open, t.trailingStop) :
      /take profit/.test(reason) ? Math.max(exitBar.open, staticTarget) : /End of data/.test(reason) ? exitBar.close : exitBar.open;
    if (!Number.isFinite(expected) || Math.abs(expected - rawExit) > Math.max(.0002, rawExit * 1e-7)) errors.push('exit_fill_rule_mismatch');
  }
  if (beforeExit.some(b => b.time < t.entryTime || b.time >= t.exitTime)) throw Error('Excursion time firewall');
  const expectedBars = (t.exitTime - t.entryTime) / 300;
  if (beforeExit.length !== expectedBars) errors.push('incomplete_pre_exit_execution');
  const max = beforeExit.length ? Math.max(...beforeExit.map(b => b.high)) : null;
  const min = beforeExit.length ? Math.min(...beforeExit.map(b => b.low)) : null;
  const mfeBps = max === null ? null : Math.max(0, (max / rawEntry - 1) * 10000);
  const maeBps = min === null ? null : Math.min(0, (min / rawEntry - 1) * 10000);
  return {entryTime: t.entryTime, exitTime: t.exitTime, regime: regime(signal, lagged), exitKind: exitKind(t), errors,
    staticStopAndTargetSameExitBar, terminalTimestampConvention: /End of data/.test(t.exitReason), preExitMfeBps: mfeBps, preExitMaeBps: maeBps,
    preExitHighReachedApproximateBaseCost: mfeBps === null ? null : mfeBps >= 24,
    preExitHighReachedApproximateDoubleCost: mfeBps === null ? null : mfeBps >= 48,
    excursionIsAchievableReturn: false};
}
module.exports = {sum, economics, groups, concentration, exitKind, regime, inspect};
