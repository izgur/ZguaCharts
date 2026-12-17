const fs = require('fs'), path = require('path'), crypto = require('crypto');
const lab = require('./btc_cost_structure_flow_lab_v1');
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(lab.DIR, name)));
function pooled(parts, key = 'filtered') {
  const count = parts.reduce((sum, p) => sum + p[key].count, 0);
  return { count, ...Object.fromEntries(['grossBps', 'bybitFeesOnlyBps', 'netBps'].map(k => [k, count ? parts.reduce((sum, p) => sum + (p[key][k] || 0) * p[key].count, 0) / count : null])) };
}
function main() {
  const plan = read('plan.json'); lab.verify(plan);
  const final = read('report.json');
  if (hash(final) !== read('report.json.receipt.json').hash) throw Error('Final report changed');
  const stages = final.sequence.map(name => { const r = read(name + '.json'); if (hash(r) !== read(name + '.json.receipt.json').hash || r.planHash !== hash(plan)) throw Error('Stage changed'); return r; });
  if (hash(stages.map(hash)) !== hash(final.stageHashes)) throw Error('Stage references changed');
  const pct = n => n === null ? '-' : (n / 100).toFixed(4) + '%';
  const lines = ['# Sequential BTC Research Results', '', 'Paper-only BTCUSDT spot. These are reused development/recorded-flow screens, NOT independent validation, account returns or executable fills.', '',
    '## 1. Cost-Aware Range Reclaim', '', '| Intended Frame | Filtered Episodes | Gross | Fees Only | Fees + Slippage | Doubled Costs | Extra Entry Delay |', '|---|---:|---:|---:|---:|---:|---:|'];
  for (const m of stages[0].models) { const s = m.filtered; lines.push(`| ${m.timeframe} | ${s.count} | ${pct(s.grossBps)} | ${pct(s.bybitFeesOnlyBps)} | ${pct(s.netBps)} | ${pct(s.doubleCostNetBps)} | ${pct(s.meanDelayedNetBps)} |`); }
  lines.push('', 'Four previously inspected half-year panels (2022-2023), fixed four-signal-bar holding horizon. Every timeframe failed its predeclared gate.',
    '15m: 1,385 baseline episodes versus 881 filtered; gross improved from -0.0029% to +0.0072%, still far below assumed costs. Incremental matched-baseline evidence did not pass.',
    '1h: gross remained negative. 4h: all 75 baseline episodes passed the room filter, so the filter added no selection value; sample, uncertainty, doubled costs and delay prevent advancement.', '',
    '## 2. Price Response To Strong Buying Pressure', '', '| Intended Frame / Prior Price Response | Episodes | Gross | Fees Only | Fees + Slippage |', '|---|---:|---:|---:|---:|');
  for (const m of stages[1].models) { const s = pooled(m.parts); lines.push(`| ${m.timeframe} / ${m.group === 'buy-pressure-price-rising' ? 'rising' : 'not rising'} | ${s.count} | ${pct(s.grossBps)} | ${pct(s.bybitFeesOnlyBps)} | ${pct(s.netBps)} |`); }
  lines.push('', 'Earlier/later parts are disclosed separately in JSON; pooling here is descriptive only. Neither group proves bullish absorption or justifies reversing a failed signal. All flow groups fail sample/evidence gates.', '',
    '## 3. Past-Only Relative Pressure', '', '| Intended Frame | Static Episodes (Same Cohort) | Relative Episodes | Relative Gross | Relative Fees Only | Relative Fees + Slippage |', '|---|---:|---:|---:|---:|---:|');
  for (const m of stages[2].models) { const s = pooled(m.parts), fixed = pooled(m.parts, 'staticPressureSameCohort'); lines.push(`| ${m.timeframe} | ${fixed.count} | ${s.count} | ${pct(s.grossBps)} | ${pct(s.bybitFeesOnlyBps)} | ${pct(s.netBps)} |`); }
  const thresholds = stages[2].thresholds;
  lines.push('', `Reference-ready feature windows: ${stages[2].referenceReadyFeatureWindows}. Observed past-only 90th-percentile thresholds ranged ${Math.min(...thresholds.map(x => x.threshold)).toFixed(3)} to ${Math.max(...thresholds.map(x => x.threshold)).toFixed(3)}.`,
    'The fixed 0.5 threshold was beyond the observed rolling 90th percentile. Relative scaling increased 15m entries from three to five on the same eligible cohort, but both versions remained negative and extremely under-sampled. This is not evidence to change the frozen test.', '',
    '## Costs And Safeguards', '', 'Means per nonoverlapping episode. Assumed global Bybit spot fees: 0.1% PER SIDE; net adds 2bps slippage PER SIDE. EU 0.25% sensitivity is separately saved in JSON. Actual account fees/fills are unverified. Missing cohorts are unavailable, not zero profit.',
    'No stop/position-sizing/portfolio execution model was fitted here. No percentile grid, exit optimization, strategy promotion, leverage, live order, Neon use, historical/final holdout access or current prospective validation access occurred. Existing frozen files remain unchanged.', '',
    '## Next Improvement', '', 'None of the 12 fixed screens qualified. Do not optimize exits to rescue them. The next useful infrastructure proposal is quote/depth/latency-based shadow execution at fixed small paper sizes, to measure a cost envelope rather than assume one. It cannot turn a negative gross edge into a positive one. This proposal has NOT been started.',
    'Keep the current prospective study unchanged. Reconsider a separately frozen future experiment only after adequate evidence; no deadline or indicator count guarantees an edge.');
  const file = path.join(lab.DIR, 'results.md');
  if (fs.existsSync(file)) { console.log('Saved human-readable results preserved'); return; }
  fs.writeFileSync(file, lines.join('\n') + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ file, qualifiedScreens: final.recommendations.passedScreens.length, stages: stages.length }));
}
if (require.main === module) main();
module.exports = { pooled, main };
