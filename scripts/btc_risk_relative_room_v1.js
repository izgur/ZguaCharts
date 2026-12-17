const fs = require('fs'), path = require('path'), crypto = require('crypto');
const parent = require('./btc_cost_structure_flow_lab_v1');
const rules = require('./btc_cost_structure_rules_v1'), costs = require('./btc_research_cost_views');
const stats = require('./btc_entry_quality_metrics'), { aggregate } = require('./btc_historical_engine_audit');
const DIR = path.resolve(__dirname, '../reports/research-campaigns/btc-risk-relative-room-v1');
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const read = f => JSON.parse(fs.readFileSync(f));
const once = (f, x) => fs.writeFileSync(f, JSON.stringify(x, null, 2), { flag: 'wx' });
const sourceHash = () => hash(['btc_risk_relative_room_v1.js', 'btc_cost_structure_flow_lab_v1.js', 'btc_cost_structure_rules_v1.js', 'btc_research_cost_views.js', 'btc_entry_quality_metrics.js', 'btc_historical_engine_audit.js'].map(f => [f, fs.readFileSync(path.join(__dirname, f), 'utf8')]));
function checked(file) {
  const value = read(file);
  if (hash(value) !== read(file + '.receipt.json').hash) throw Error('Receipt mismatch: ' + file);
  return value;
}
function parents() {
  const plan = read(path.join(parent.DIR, 'plan.json')); parent.verify(plan);
  const report = checked(path.join(parent.DIR, 'report.json'));
  const stages = report.sequence.map(n => checked(path.join(parent.DIR, n + '.json')));
  if (report.planHash !== hash(plan) || hash(stages.map(hash)) !== hash(report.stageHashes) || stages.some(s => s.planHash !== hash(plan) || s.reservedHoldoutConsumed !== false)) throw Error('Parent scope/stage mismatch');
  return { plan, report, historical: stages[0] };
}
function prepare() {
  if (fs.existsSync(path.join(DIR, 'plan.json'))) { const p = read(path.join(DIR, 'plan.json')); verify(p); return p; }
  if (fs.existsSync(DIR)) throw Error('Unplanned directory requires audit');
  const p = parents();
  const plan = { at: new Date().toISOString(), symbol: 'BTCUSDT', market: 'spot', paperOnly: true,
    sourceHash: sourceHash(), parentPlanHash: hash(p.plan), parentReportHash: hash(p.report), parentStageHash: hash(p.historical),
    historicalInputHash: p.plan.historicalInputHash, timeframes: p.plan.timeframes, panels: p.plan.panels,
    horizonBars: 4, warmupBars: 600, minimumNetRoomRisk: 1.5, alpha: .05 / 15,
    costReference: p.plan.costReference,
    definition: 'At signal close: room=(prior20High/close-1)*10000; invalidation distance=(close-low)/close*10000; C=flat-price round-trip spot cost. Require existing room/ATR filter AND (room-C)/(invalidation distance+C)>=1.5. Signal wick low is an invalidation proxy, not an executed stop. No grid or fitted threshold.',
    execution: 'Identical next-open entries and four-signal-bar open-to-open holding period; extra one-bar entry delay and double-cost stress. No stop/target orders, risk sizing or portfolio compounding modeled.',
    evidence: 'Four reused 2022-2023 historical development panels only. Three new comparisons plus prior twelve screens; alpha=.05/15 is not a correction for the entire lifetime research search. No independent validation.',
    gates: { total: 100, eachPanel: 20, positiveNetPanels: 3, positiveDoubleCostLowerBound: true, positiveMatchedExcessLowerBound: true },
    matching: 'Compare new filter against existing room-passing reclaim pool, exact signal week/EMA regime/ATR bin; 100 draws, >=80 valid, calendar-week blocks.',
    safeguards: ['No reserved holdouts or prospective validation accessed.', 'No candidate resets, trading, leverage, database or external requests.', 'Failed comparisons do not trigger automatic parameter searches.'] };
  fs.mkdirSync(DIR); once(path.join(DIR, 'plan.json'), plan); once(path.join(DIR, 'plan.receipt.json'), { hash: hash(plan) }); return plan;
}
function verify(plan) {
  const p = parents();
  if (hash(plan) !== read(path.join(DIR, 'plan.receipt.json')).hash || sourceHash() !== plan.sourceHash || hash(p.plan) !== plan.parentPlanHash || hash(p.report) !== plan.parentReportHash || hash(p.historical) !== plan.parentStageHash) throw Error('Frozen source/parent/plan changed');
}
function riskRoom(bar, costBps, minimum = 1.5) {
  if (![bar.close, bar.low, bar.priorHigh20, costBps, minimum].every(Number.isFinite) || bar.close <= 0 || bar.low <= 0 || bar.low >= bar.close || costBps < 0 || minimum <= 0) return { pass: false, ratio: null };
  const roomBps = (bar.priorHigh20 / bar.close - 1) * 10000;
  const invalidationBps = (bar.close - bar.low) / bar.close * 10000;
  const ratio = (roomBps - costBps) / (invalidationBps + costBps);
  return { pass: ratio >= minimum, ratio, roomBps, invalidationBps };
}
const summary = rows => ({ ...costs.summarize(rows), delayedCount: rows.filter(r => Number.isFinite(r.delayedNetBps)).length,
  meanDelayedNetBps: stats.mean(rows.map(r => r.delayedNetBps).filter(Number.isFinite)) });
function failures(rows, cells, inference, plan) {
  const reasons = [];
  if (rows.length < plan.gates.total || cells.some(c => c.selected.count < plan.gates.eachPanel)) reasons.push('insufficient_panel_samples');
  if (cells.filter(c => c.selected.netBps > 0).length < plan.gates.positiveNetPanels) reasons.push('unstable_after_cost_panels');
  if (!(inference.absolute.lower > 0)) reasons.push('no_positive_double_cost_lower_bound');
  if (!inference.comparison.available || !(inference.comparison.excessInterval.lower > 0)) reasons.push('no_incremental_filter_lower_bound');
  return reasons;
}
function analyze(input, plan, previous) {
  if (hash(input) !== plan.historicalInputHash) throw Error('Input hash mismatch');
  parent.validateHistory(input.execution);
  const cells = [];
  for (const frame of plan.timeframes) for (const panel of plan.panels) {
    const original = parent.historicalCell(input.execution, frame, panel, plan);
    const old = previous.cells.find(c => c.timeframe === frame.name && c.panel === panel.id);
    for (const cohort of ['baseline', 'filtered']) for (const key of ['count', 'grossBps', 'bybitFeesOnlyBps', 'netBps', 'doubleCostNetBps', 'meanDelayedNetBps']) {
      if (!old || original[cohort][key] !== old[cohort][key]) throw Error('Parent cohort reproduction failed: ' + frame.name + panel.id + cohort + key);
    }
    const lower = input.execution.filter(b => b.time >= panel.from - plan.warmupBars * frame.seconds && b.time < panel.to);
    const features = new Map(rules.enrich(aggregate(lower, frame.seconds)).map(b => [b.time, b]));
    const pool = original.pool.filter(r => r.roomPassed).map(r => ({ ...r,
      riskRoom: riskRoom(features.get(r.signalTime), -costs.spotNet(1, 1, .1, 2), plan.minimumNetRoomRisk) }));
    const rows = stats.nonoverlap(pool.filter(r => r.riskRoom.pass));
    cells.push({ timeframe: frame.name, panel: panel.id, parentReproduced: true, baseline: original.baseline,
      roomOnly: original.filtered, selected: summary(rows), eligibleBeforeNonoverlap: pool.length,
      ratioPassBeforeNonoverlap: pool.filter(r => r.riskRoom.pass).length, rows, pool });
  }
  const models = plan.timeframes.map(frame => {
    const selected = cells.filter(c => c.timeframe === frame.name), rows = selected.flatMap(c => c.rows), pool = selected.flatMap(c => c.pool);
    const inference = { absolute: stats.weeklyInterval(rows, 'doubleCostNetBps', plan.alpha, stats.seed('risk-room:' + frame.name)),
      comparison: stats.compare(rows, pool, 'risk-room-incremental:' + frame.name, { draws: 100, alpha: plan.alpha }) };
    const rejected = failures(rows, selected, inference, plan);
    return { name: `Btc${frame.name}RiskRelativeRoomScreenV1`, timeframe: frame.name,
      baseline: summary(stats.nonoverlap(pool)), selected: summary(rows), inference, failures: rejected,
      eligibleForFreshProtocolReview: rejected.length === 0 };
  });
  return { evidence: plan.evidence, models, cells: cells.map(({ pool, rows, ...c }) => ({ ...c,
    episodeAudit: rows.map(r => ({ signalTime: r.signalTime, entryTime: r.entryTime, exitTime: r.exitTime, ...r.riskRoom })) })),
    caveats: ['Signal-close room may disappear at next-open gaps; no target attainment assumed.',
      'Mean unit-cash returns per episode, not account return; no executed invalidation stop or equal-risk sizing.',
      'Delayed entries keep the same selected signals but require complete delayed outcomes; delayed counts shown.',
      'No validation, strategy promotion or automated threshold followup.'] };
}
function markdown(report) {
  const pct = x => x === null ? 'N/A' : (x / 100).toFixed(4) + '%';
  const lines = ['# BTCUSDT Risk-Relative Room V1', '', 'Reused 2022-2023 development history. Spot, long-only screening; no independently validated strategy.', '',
    'Means per nonoverlapping episode, not account returns. Assumed Bybit global spot taker fees: 0.1% per side; modeled slippage: 2 bps per side. Account fees unverified. EU sensitivity: 0.25% per side. Double stress: 0.2% fees + 4 bps slippage per side.', '',
    '| Signal | Filter | N | Gross | Fees only | Net | EU net | Double cost | Delayed net (N) |', '|---|---|---:|---:|---:|---:|---:|---:|---:|'];
  for (const m of report.models) for (const [label, s] of [['Room only', m.baseline], ['Risk-relative', m.selected]]) lines.push(`| ${m.timeframe} | ${label} | ${s.count} | ${pct(s.grossBps)} | ${pct(s.bybitFeesOnlyBps)} | ${pct(s.netBps)} | ${pct(s.euNetBps)} | ${pct(s.doubleCostNetBps)} | ${pct(s.meanDelayedNetBps)} (${s.delayedCount}) |`);
  lines.push('', '## Gates');
  for (const m of report.models) lines.push(`- ${m.name}: ${m.failures.join(', ') || 'manual fresh-protocol review only'}.`);
  lines.push('', ...report.caveats.map(c => '- ' + c), ''); return lines.join('\n');
}
function main() {
  if (process.argv.length > 2) throw Error('No arguments accepted');
  const plan = prepare(); verify(plan);
  const file = path.join(DIR, 'report.json');
  if (fs.existsSync(file)) {
    const r = checked(file);
    if (r.planHash !== hash(plan) || r.symbol !== 'BTCUSDT' || r.reservedHoldoutConsumed !== false || r.paperOnly !== true) throw Error('Report scope mismatch');
    console.log('Completed risk-relative screen preserved'); return;
  }
  const lock = path.join(DIR, 'worker.lock'); once(lock, { pid: process.pid });
  try {
    const marker = path.join(DIR, 'started.json');
    if (fs.existsSync(marker)) throw Error('Interrupted attempt requires audit');
    once(marker, { at: new Date().toISOString(), planHash: hash(plan) });
    const input = read(path.resolve(__dirname, '../reports/research-campaigns/btc-fixed-history-v1/4h/input.json'));
    const result = analyze(input, plan, parents().historical); verify(plan);
    const report = { at: new Date().toISOString(), symbol: 'BTCUSDT', market: 'spot', paperOnly: true, reservedHoldoutConsumed: false, planHash: hash(plan), ...result };
    once(file, report); once(file + '.receipt.json', { hash: hash(report) });
    fs.writeFileSync(path.join(DIR, 'results.md'), markdown(report), { flag: 'wx' });
    console.log(JSON.stringify(report.models));
  } finally { fs.unlinkSync(lock); }
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { riskRoom, failures, analyze, markdown, checked, main, DIR };
