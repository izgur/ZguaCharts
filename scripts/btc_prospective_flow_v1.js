const fs = require('fs'), path = require('path'), crypto = require('crypto');
const quality = require('./btc_spot_execution_quality'), edge = require('./btc_spot_flow_edge_audit');
const stats = require('./btc_entry_quality_metrics'), costs = require('./btc_research_cost_views');
const DIR = path.resolve(__dirname, '../reports/research-campaigns/btc-prospective-flow-v1');
const MINUTE = 60000, DAY = 86400000;
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file));
const once = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2), { flag: 'wx' });
const dependencies = ['btc_prospective_flow_v1.js', 'btc_research_cost_views.js', 'btc_spot_execution_quality.js', 'btc_spot_flow_edge_audit.js', 'btc_execution_cost_audit.js', 'btc_entry_quality_metrics.js'];
const sourceHash = () => hash(dependencies.map(f => [f, fs.readFileSync(path.join(__dirname, f), 'utf8')]));
function prepare(now = Date.now()) {
  const file = path.join(DIR, 'plan.json');
  if (fs.existsSync(file)) { const p = read(file); verify(p); return p; }
  if (fs.existsSync(DIR)) throw Error('Unplanned prospective directory requires audit');
  const start = Date.parse('2026-11-03T00:00:00Z');
  if (now >= start) throw Error('Cannot pre-register after prospective observations begin');
  const plan = { createdAt: new Date(now).toISOString(), symbol: 'BTCUSDT', market: 'spot', paperOnly: true,
    sourceHash: sourceHash(), developmentStart: start, developmentEnd: Date.parse('2026-11-24T00:00:00Z'),
    validationStart: Date.parse('2026-11-24T00:00:00Z'), validationEnd: Date.parse('2026-12-15T00:00:00Z'),
    timeframes: [{ name: '15m', minutes: 15 }, { name: '1h', minutes: 60 }, { name: '4h', minutes: 240 }],
    rules: ['continuation', 'absorption'], familySize: 6, alpha: .05 / 6,
    features: 'Shared lagged 15-minute price momentum and last-five-minute taker/depth features. Frame defines decision cadence and fixed holding horizon, not separate indicator optimization. 16 complete publication-proven feature minutes ending one minute before decision.',
    thresholds: { takerImbalance: .5, depthImbalance: 0 },
    costs: { primary: 'Global Bybit spot reference taker 0.1% per side plus assumed 2bps slippage per side', euSensitivityFeePct: .25, grossAlwaysDisclosed: true, accountVerified: false, sources: costs.SOURCES },
    gates: { developmentEpisodes: 100, validationEpisodes: 50, developmentDays: 7, validationDays: 3, minimumBlocks: 3 },
    selection: 'No ranking or tuning: evaluate all six predeclared cells with family-adjusted bounds. A review candidate must pass development and validation, positive doubled-cost and incremental-net lower bounds. No automatic tactic launch or promotion.',
    execution: 'Long-only, no leverage. First-trade price proxies within five seconds at entry/exit, complete intervening minutes; not executable quotes or guaranteed fills.',
    validationPolicy: 'Read/score validation once, only after validationEnd. Crossing outcomes excluded. No earlier validation previews. Reserved historical/final holdouts never accessed. No final prospective stage is authorized.',
    failurePolicy: 'Exclusive attempt and report files; interrupted attempts require audit. Insufficient coverage/sample is a failure, not permission to relax gates.' };
  fs.mkdirSync(DIR); once(file, plan); once(path.join(DIR, 'plan.receipt.json'), { hash: hash(plan) }); return plan;
}
function verify(plan) {
  if (hash(plan) !== read(path.join(DIR, 'plan.receipt.json')).hash || plan.sourceHash !== sourceHash()) throw Error('Frozen prospective source/plan changed');
}
function verifySaved(key, plan, directory = DIR) {
  const file = path.join(directory, key + '.json'), report = read(file);
  const input = read(path.join(directory, key + '-input.json'));
  const receipt = read(path.join(directory, key + '-input.receipt.json'));
  if (hash(report) !== read(file + '.receipt.json').hash || hash(input) !== receipt.hash || report.inputHash !== receipt.hash || report.planHash !== hash(plan) || report.paperOnly !== true || report.reservedHoldoutConsumed !== false) throw Error('Saved stage/input integrity failure');
  return report;
}
function stageBounds(plan, stage, now) {
  if (!['development', 'validation'].includes(stage)) throw Error('Unknown stage');
  if (stage === 'validation' && now < plan.validationEnd) throw Error('Validation remains locked');
  const start = stage === 'development' ? plan.developmentStart : plan.validationStart;
  const end = Math.min(now, stage === 'development' ? plan.developmentEnd : plan.validationEnd);
  return { start, end };
}
function selectRule(row, rule) {
  if (!['continuation', 'absorption'].includes(rule)) throw Error('Unknown rule');
  return (rule === 'continuation' ? row.priceMomentumBps >= 0 : row.priceMomentumBps < 0);
}
function buildRows(assessment, availability, asOf, plan, bounds) {
  const index = new Map(assessment.rows.map(r => [r.minute, r]));
  const output = [], rejected = {};
  for (const frame of plan.timeframes) {
    const opportunities = assessment.rows.filter(r => r.minute >= bounds.start && r.minute < bounds.end && r.minute % (frame.minutes * MINUTE) === 0)
      .map(r => ({ opportunityId: frame.name + ':' + r.minute, decisionTimeMs: r.minute }));
    const joins = quality.joinSpotExecutionOpportunities({ assessment, opportunities, availabilityByMinuteMs: availability, windowMinutes: 16, lagMinutes: 1, maxAgeMs: 20 * MINUTE });
    for (const j of joins) {
      if (!j.accepted) { rejected[j.rejectionReason] = (rejected[j.rejectionReason] || 0) + 1; continue; }
      const f = edge.features(j.minutes), o = edge.outcome(j.decisionTimeMs, frame.minutes, index, asOf);
      if (!f || !o || o.exitTime + MINUTE > bounds.end) continue;
      const day = Math.floor(o.entryTime / DAY), bin = Math.abs(f.priceMomentumBps) < 5 ? 'small' : Math.abs(f.priceMomentumBps) < 15 ? 'medium' : 'large';
      output.push({ ...f, ...o, ...costs.spotViews(index.get(o.entryTime).open, index.get(o.exitTime).open), timeframe: frame.name,
        day, week: day, stratum: day + ':' + bin });
    }
  }
  return { rows: output, rejected };
}
function evaluate(rows, plan, stage) {
  return plan.timeframes.flatMap(frame => plan.rules.map(rule => {
    const pool = rows.filter(r => r.timeframe === frame.name && selectRule(r, rule));
    const baseline = stats.nonoverlap(pool), filtered = stats.nonoverlap(pool.filter(r => r.takerImbalance >= plan.thresholds.takerImbalance && r.depthImbalance > plan.thresholds.depthImbalance));
    const name = `Btc${frame.name}Flow${rule === 'continuation' ? 'Continuation' : 'Absorption'}ProspectiveV1`;
    const absolute = stats.weeklyInterval(filtered, 'doubleCostNetBps', plan.alpha, stats.seed(stage + name));
    const comparison = stats.compare(filtered, pool, stage + name, { draws: 100, alpha: plan.alpha });
    const reasons = [];
    const summary = costs.summarize(filtered);
    if (summary.count < plan.gates[stage + 'Episodes']) reasons.push('insufficient_episodes');
    if (summary.days < plan.gates[stage + 'Days'] || absolute.blocks < plan.gates.minimumBlocks) reasons.push('insufficient_days');
    if (!(absolute.lower > 0)) reasons.push('nonpositive_cost_stressed_lower_bound');
    if (!comparison.available || !(comparison.excessInterval.lower > 0)) reasons.push('no_incremental_flow_lower_bound');
    return { name, intendedTimeframe: frame.name, rule, baseline: costs.summarize(baseline), filtered: summary,
      absoluteDoubleCostInterval: { ...absolute, blockUnit: 'UTC-day' }, comparison: { ...comparison, note: 'Exact UTC-day and price-momentum-bin matching; day-block bootstrap. Proxy returns, not executable profit.' }, failures: reasons, passes: reasons.length === 0 };
  }));
}
async function main(args = process.argv.slice(2)) {
  if (args.length > 1 || !['--prepare', '--checkpoint', '--validate'].includes(args[0] || '--checkpoint')) throw Error('Unknown command');
  const now = Date.now(), plan = prepare(now); verify(plan);
  if (args[0] === '--prepare') { console.log(JSON.stringify({ phase: 'protocol-frozen', directory: DIR, planHash: hash(plan) })); return; }
  const lock = path.join(DIR, 'worker.lock');
  once(lock, { pid: process.pid, at: new Date(now).toISOString() });
  try {
  const stage = args[0] === '--validate' ? 'validation' : 'development';
  const bounds = stageBounds(plan, stage, now);
  if (now < plan.developmentStart) { console.log(JSON.stringify({ phase: 'waiting-for-prospective-start', start: new Date(plan.developmentStart).toISOString(), paperOnly: true })); return; }
  const key = stage === 'validation' ? 'validation' : now >= plan.developmentEnd ? 'development-final' : 'development-' + new Date(now).toISOString().slice(0, 10);
  const file = path.join(DIR, key + '.json');
  const marker = path.join(DIR, key + '.started.json');
  for (const name of fs.readdirSync(DIR).filter(n => n.endsWith('.started.json'))) if (!fs.existsSync(path.join(DIR, name.replace('.started.json', '.json')))) throw Error('Interrupted stage requires audit: ' + name);
  for (const name of fs.readdirSync(DIR).filter(n => /^(development-(?:\d{4}-\d{2}-\d{2}|final)|validation)\.json$/.test(n))) verifySaved(name.slice(0, -5), plan);
  if (fs.existsSync(file)) { console.log(JSON.stringify({ phase: 'saved-stage-preserved', file })); return; }
  if (stage === 'validation' && !fs.existsSync(path.join(DIR, 'development-final.json'))) throw Error('Seal development before validation');
  once(marker, { at: new Date(now).toISOString(), stage, bounds, planHash: hash(plan) });
  const input = await quality.readSpotExecutionAudit();
  const assessment = { ...input.assessment, rows: input.assessment.rows.filter(r => r.minute >= bounds.start - 17 * MINUTE && r.minute + MINUTE <= bounds.end && Math.max(r.lastReceiveTime || 0, r.lastBookReceiveTime || 0) <= now) };
  const publication = await quality.readSpotPublicationAvailability({ assessment, asOfMs: now });
  const snapshot = { assessment, availabilityByMinuteMs: publication.availabilityByMinuteMs, asOfMs: now, bounds };
  once(path.join(DIR, key + '-input.json'), snapshot); once(path.join(DIR, key + '-input.receipt.json'), { hash: hash(snapshot) });
  const built = buildRows(assessment, publication.availabilityByMinuteMs, now, plan, bounds), results = evaluate(built.rows, plan, stage);
  let candidatesForReview = [];
  if (stage === 'validation') {
    const dev = verifySaved('development-final', plan);
    candidatesForReview = results.filter(r => r.passes && dev.results.some(d => d.name === r.name && d.passes)).map(r => r.name);
  }
  verify(plan);
  const report = { at: new Date().toISOString(), paperOnly: true, symbol: 'BTCUSDT', stage, bounds, planHash: hash(plan), inputHash: hash(snapshot),
    publication: publication.summary, rejected: built.rejected, results, candidatesForReview, executionReadiness: 'NOT_VERIFIED_ACCOUNT_FEES_OR_EXECUTABLE_FILLS',
    strategyExperimentStarted: false, reservedHoldoutConsumed: false };
  once(file, report); once(file + '.receipt.json', { hash: hash(report) });
  console.log(JSON.stringify({ phase: 'stage-complete', stage, file, candidatesForReview, paperOnly: true }));
  } finally { fs.unlinkSync(lock); }
}
if (require.main === module) main().catch(e => { console.error(e.stack); process.exitCode = 1; });
module.exports = { prepare, verify, verifySaved, stageBounds, selectRule, buildRows, evaluate, main, DIR };
