'use strict';
const fs = require('node:fs'), path = require('node:path');
const P = require('./btc_plan1_policy_v1');
const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'reports/research-campaigns/btc-plan1-4h-v1');
function economics(trades, from, to) {
  if (!(to > from)) throw Error('Invalid attribution interval');
  let turnover = 0, committedSeconds = 0, heldSeconds = 0, previousExit = from;
  const totals = {count: 0, gross: 0, fees: 0, slippage: 0, net: 0}, exits = new Map();
  for (const t of trades) {
    if (t.side !== 'long' || ![t.entryFillTime, t.exitFillTime, t.notional, t.grossPnl, t.feePaid, t.slippagePaid, t.netPnl].every(Number.isFinite) ||
        t.notional <= 0 || t.entryFillTime < previousExit || t.entryFillTime < from || t.exitFillTime < t.entryFillTime || t.exitFillTime >= to ||
        Math.abs(t.grossPnl - t.feePaid - t.slippagePaid - t.netPnl) > .001) throw Error('Invalid saved trade');
    previousExit = t.exitFillTime;
    const duration = t.exitFillTime - t.entryFillTime;
    turnover += t.notional; committedSeconds += duration * t.notional; heldSeconds += duration;
    const reason = String(t.exitReason), row = exits.get(reason) || {reason, count: 0, gross: 0, fees: 0, slippage: 0, net: 0};
    for (const r of [totals, row]) {
      r.count++; r.gross += t.grossPnl; r.fees += t.feePaid; r.slippage += t.slippagePaid; r.net += t.netPnl;
    }
    exits.set(reason, row);
  }
  const view = r => ({...r, grossPct: r.count ? r.gross / 100 : null,
    feesOnlyPct: r.count ? (r.gross - r.fees) / 100 : null, netPct: r.count ? r.net / 100 : null});
  return {totals: view(totals), entryTurnoverCurrency: turnover,
    durationWeightedEntryNotionalPctOfInitialCapital: committedSeconds / ((to - from) * 10000) * 100,
    timeInPositionPct: heldSeconds / (to - from) * 100,
    meanEntryNotionalCurrency: trades.length ? turnover / trades.length : null,
    meanHoldHours: trades.length ? heldSeconds / trades.length / 3600 : null,
    turnoverWeightedGrossBps: turnover ? totals.gross / turnover * 10000 : null,
    turnoverWeightedFeesOnlyBps: turnover ? (totals.gross - totals.fees) / turnover * 10000 : null,
    turnoverWeightedNetBps: turnover ? totals.net / turnover * 10000 : null,
    costShareOfGrossPct: totals.gross > 0 ? (totals.fees + totals.slippage) / totals.gross * 100 : null,
    exits: [...exits.values()].map(view)};
}
function main() {
  if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 2) throw Error('Local-only diagnostic, no arguments');
  const plan = P.verified(DIR, 'plan.json'), completion = P.verified(DIR, 'completion.json');
  if (completion.planHash !== P.objectHash(plan)) throw Error('Plan mismatch');
  for (const [file, digest] of Object.entries(plan.sources)) {
    if (P.hash(fs.readFileSync(path.join(ROOT, file))) !== digest) throw Error('Frozen source mismatch');
  }
  for (const [file, digest] of Object.entries(completion.files)) {
    if (P.hash(fs.readFileSync(path.join(DIR, file))) !== digest) throw Error('Completed output mismatch');
  }
  const ledger = fs.readFileSync(path.join(DIR, 'trials.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  const report = P.verified(DIR, 'results.json'), inputs = {}, rows = [];
  for (const s of report.fullScreens) {
    const matches = ledger.filter(r => r.spec === s.spec.id && r.scenario === 'base' && r.role === 'full-development');
    if (matches.length !== 1) throw Error('Ambiguous base cell');
    const entry = matches[0];
    if (!/^cell-[a-f0-9]{24}\.json$/.test(entry.file)) throw Error('Cell filename mismatch');
    const cell = P.verified(DIR, entry.file);
    if (P.hash(fs.readFileSync(path.join(DIR, entry.file))) !== entry.resultHash || cell.identity !== entry.identity || cell.spec.id !== entry.spec ||
        cell.scenario !== 'base' || cell.from !== P.FROM || cell.to !== P.END) throw Error('Cell identity mismatch');
    const value = economics(cell.trades, cell.from, cell.to);
    if (value.totals.count !== cell.metrics.trades || Math.abs(value.totals.netPct - cell.metrics.netPct) > 1e-8) throw Error('Metrics mismatch');
    inputs[entry.file] = P.objectHash(cell); rows.push({id: entry.spec, ...value});
  }
  const sourceHash = P.hash(fs.readFileSync(__filename)), resultHash = P.objectHash(report);
  const name = 'development-economics-v1.json';
  if (fs.existsSync(path.join(DIR, name))) {
    const old = P.verified(DIR, name);
    if (old.sourceHash !== sourceHash || old.resultHash !== resultHash || P.objectHash(old.inputs) !== P.objectHash(inputs)) throw Error('Diagnostic identity changed');
    console.log('Plan1 economics preserved'); return;
  }
  P.writeOnce(DIR, name, {at: new Date().toISOString(), sourceHash, resultHash, inputs,
    symbol: 'BTCUSDT', timeframe: '4h', market: 'spot', paperOnly: true, developmentOnly: true,
    assumptions: {feePctPerSide: .1, slippageBpsPerSide: 2, actualAccountFeesVerified: false}, rows,
    limitations: ['Existing development trades only; no new strategy runs, tuning, validation or holdout access.',
      'Committed capital uses entry notional held constant over each saved holding interval, divided by initial capital. It is not marked-to-market exposure or contemporaneous equity utilization.',
      'Gross and fees-only are attribution on the same costed sizing path, not separately resized backtests.',
      'Turnover-weighted basis points and exit buckets are descriptive, not alpha, risk matching, causal evidence or new qualification gates.',
      'All original gates remain failed; conditional rolling stage remains skipped.']});
  console.log('Plan1 economics saved');
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = {economics};
