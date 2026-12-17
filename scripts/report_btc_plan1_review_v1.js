'use strict';
const fs = require('node:fs'), path = require('node:path');
const P = require('./btc_plan1_policy_v1');
const ROOT = path.resolve(__dirname, '..'), DIR = path.join(ROOT, 'reports/research-campaigns/btc-plan1-4h-v1');
function attribution(trades) {
  const years = new Map();
  for (const t of trades) {
    const year = new Date(t.exitFillTime * 1000).getUTCFullYear(), r = years.get(year) || {year, count: 0, gross: 0, fees: 0, slippage: 0, net: 0};
    r.count++; r.gross += t.grossPnl; r.fees += t.feePaid; r.slippage += t.slippagePaid; r.net += t.netPnl; years.set(year, r);
  }
  return [...years.values()].map(r => ({year: r.year, count: r.count, grossPct: r.gross / 100,
    feesOnlyPct: (r.gross - r.fees) / 100, netPct: r.net / 100, slippageCurrency: r.slippage}));
}
function passiveRisk(input) {
  const first = input.signals.find(b => b.time >= P.FROM), last = input.signals.at(-1);
  const qty = 10000 / (first.open * 1.0002 * 1.001);
  const marks = input.execution.filter(b => b.time >= P.FROM).map(b => ({time: b.time + 300, equity: qty * b.low}));
  marks.push(...input.signals.filter(b => b.time >= P.FROM).map(b => ({time: b.time + 14400, equity: qty * b.close})));
  marks.push({time: input.to, equity: qty * last.close * .9998 * .999});
  marks.sort((a, b) => a.time - b.time || a.equity - b.equity);
  let peak = 10000, dd = 0;
  for (const r of marks) { peak = Math.max(peak, r.equity); dd = Math.max(dd, 100 * (peak - r.equity) / peak); }
  return {drawdownPct: dd, exposurePct: 100, initialEquity: 10000,
    note: 'Full-exposure passive BTC, marked with 5m lows/4h closes and terminal costs; same conservative mark ordering, not risk matched or an executable intrabar path.'};
}
function main() {
  if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 2) throw Error('Local-only Plan1 review, no arguments');
  const completion = P.verified(DIR, 'completion.json'), plan = P.verified(DIR, 'plan.json');
  if (completion.planHash !== P.objectHash(plan)) throw Error('Completion plan mismatch');
  for (const [name, digest] of Object.entries(completion.files)) if (P.hash(fs.readFileSync(path.join(DIR, name))) !== digest) throw Error('Completed output changed');
  for (const [file, digest] of Object.entries(plan.sources)) if (P.hash(fs.readFileSync(path.join(ROOT, file))) !== digest) throw Error('Original source pin changed');
  const report = P.verified(DIR, 'results.json'), sourceHash = P.hash(fs.readFileSync(__filename));
  const existing = path.join(DIR, 'development-review-v1.json');
  if (fs.existsSync(existing)) {
    const old = P.verified(DIR, 'development-review-v1.json');
    if (old.sourceHash !== sourceHash || old.resultHash !== P.objectHash(report)) throw Error('Review source/result changed');
    console.log('Plan1 review preserved'); return;
  }
  const ledger = fs.readFileSync(path.join(DIR, 'trials.jsonl'), 'utf8').trim().split('\n').map(JSON.parse), rows = [];
  for (const s of report.fullScreens) {
    const entry = ledger.find(r => r.spec === s.spec.id && r.scenario === 'base' && r.role === 'full-development');
    const cell = P.verified(DIR, entry.file);
    const wins = cell.trades.filter(t => t.netPnl > 0).map(t => t.netPnl).sort((a, b) => b - a);
    rows.push({id: s.spec.id, metrics: cell.metrics, years: attribution(cell.trades), failures: s.gate.failures,
      arithmeticNetWithoutFiveLargestWinnersPct: (cell.trades.reduce((v, t) => v + t.netPnl, 0) - wins.slice(0, 5).reduce((a, b) => a + b, 0)) / 100,
      holdHoursMean: cell.trades.length ? cell.trades.reduce((v, t) => v + (t.exitFillTime - t.entryFillTime) / 3600, 0) / cell.trades.length : null});
  }
  const source = path.join(ROOT, plan.inputFile);
  if (plan.inputFile !== 'reports\\research-campaigns\\btc-fixed-history-v1\\4h\\input.json' && plan.inputFile !== 'reports/research-campaigns/btc-fixed-history-v1/4h/input.json') throw Error('Review input allowlist mismatch');
  const raw = fs.readFileSync(source); if (P.hash(raw) !== plan.inputHash) throw Error('Review input changed');
  const input = JSON.parse(raw); P.range(input.signals[0].time, input.to);
  if (input.from !== P.FROM || input.to !== P.END) throw Error('Review development bounds');
  P.writeOnce(DIR, 'development-review-v1.json', {at: new Date().toISOString(), symbol: 'BTCUSDT', timeframe: '4h', paperOnly: true,
    developmentOnly: true, sourceHash, resultHash: P.objectHash(report), rows, passiveRisk: passiveRisk(input),
    limitations: ['Descriptive attribution only, no altered rules or new strategy outcomes.',
      'Deleting winning PnLs is not a rerun or a realizable alternate portfolio.',
      'Raw bar exposure includes the engine warmup denominator, not average notional exposure.',
      'Risk-matched rolling comparison was conditional and correctly skipped; passive full exposure is not a fair risk comparison.',
      'No new test, holdout or future strategy observer is authorized by this review.']});
  console.log('Plan1 development review saved');
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = {attribution, passiveRisk};
