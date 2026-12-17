const fs = require('fs'), path = require('path'), crypto = require('crypto');
const rules = require('./btc_cost_structure_rules_v1'), costs = require('./btc_research_cost_views');
const stats = require('./btc_entry_quality_metrics'), { aggregate } = require('./btc_historical_engine_audit');
const quality = require('./btc_spot_execution_quality'), edge = require('./btc_spot_flow_edge_audit');
const v4 = require('./btc_entry_comparison_v4'), prospective = require('./btc_prospective_flow_v1');
const followup = require('./btc_spot_flow_reassess'), guard = require('./run_spot_flow_checkpoint');
const BASE = path.resolve(__dirname, '../reports/research-campaigns'), DIR = path.join(BASE, 'btc-cost-structure-flow-lab-v1');
const M = 60000, DAY = 86400000;
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file));
const once = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2), { flag: 'wx' });
const CODE = ['btc_cost_structure_flow_lab_v1.js', 'btc_cost_structure_rules_v1.js', 'btc_research_cost_views.js', 'btc_entry_quality_metrics.js', 'btc_historical_engine_audit.js', 'btc_spot_execution_quality.js', 'btc_spot_flow_edge_audit.js', 'btc_entry_comparison_v4.js', 'btc_prospective_flow_v1.js', 'btc_spot_flow_reassess.js', 'run_spot_flow_checkpoint.js'];
const sourceHash = () => hash(CODE.map(f => [f, fs.readFileSync(path.join(__dirname, f), 'utf8')]));
function prepare() {
  const file = path.join(DIR, 'plan.json');
  if (fs.existsSync(file)) { const p = read(file); verify(p); return p; }
  if (fs.existsSync(DIR)) throw Error('Unplanned lab directory requires audit');
  const parent = read(path.join(BASE, 'btc-entry-comparison-v4/plan.json')); v4.verify(parent);
  const current = read(path.join(prospective.DIR, 'plan.json')); prospective.verify(current);
  followup.verify(read(path.join(followup.DIR, 'plan.json')));
  const folder = path.join(followup.DIR, 'checkpoints'), names = fs.readdirSync(folder);
  guard.validateHistory(names, name => read(path.join(folder, name)));
  const latest = names.filter(n => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().at(-1);
  if (!latest) throw Error('Completed recorded-flow snapshot required');
  const snapshotKey = latest.slice(0, 10), flowReport = read(path.join(folder, latest));
  if (flowReport.data.asOfMs >= current.validationStart) throw Error('Do not use prospective validation-period flow');
  const plan = { at: new Date().toISOString(), symbol: 'BTCUSDT', market: 'spot', paperOnly: true, sourceHash: sourceHash(),
    historicalInputHash: parent.inputHash, parentPlanHash: hash(parent), prospectivePlanHash: hash(current),
    snapshotKey, flowInputHash: flowReport.inputHash, flowReportHash: hash(flowReport),
    timeframes: [{ name: '15m', seconds: 900 }, { name: '1h', seconds: 3600 }, { name: '4h', seconds: 14400 }],
    panels: Array.from({ length: 4 }, (_, i) => ({ id: `${2022 + Math.floor(i / 2)}-H${i % 2 + 1}`, from: Date.UTC(2022 + Math.floor(i / 2), i % 2 * 6, 1) / 1000, to: Date.UTC(2022 + Math.floor(i / 2), i % 2 * 6 + 6, 1) / 1000 })),
    familySize: 12, alpha: .05 / 12, horizonBars: 4, warmupBars: 600,
    costReference: { feePctPerSide: .1, slippageBpsPerSide: 2, euFeePctPerSide: .25, accountVerified: false, sources: costs.SOURCES },
    sequence: ['cost-aware-structure', 'price-response-to-flow', 'past-only-relative-pressure'],
    structure: 'One closed-candle failed 20-bar breakdown reclaim: low below prior20 low, close back above it, bullish body. Compare all such entries with the same entries requiring prior20-high room AND two-ATR volatility scale >=2 modeled round-trip costs. These are scale screens, not forecasts of attainable movement. Next signal open entry, fixed four-bar future open exit; one additional bar delay disclosed.',
    historyEvidence: 'All four 2022-2023 half-year panels were previously inspected development history. No historical validation/final block is loaded or scored. This is a new filter comparison on reused data, not independent validation or an executable strategy backtest.',
    structureGate: '>=100 filtered nonoverlapping episodes, >=20 in every panel, positive net in >=3/4 panels, positive family-adjusted weekly doubled-cost absolute and matched reclaim-baseline excess lower bounds. Exact week/regime/ATR-bps-bin matches, >=80/100 valid draws.',
    flowCutTime: Date.parse('2026-11-01T00:00:00Z'),
    response: 'Classify taker imbalance >=0.5 by prior15m price rising versus not rising. No bullish/bearish absorption label or short entry is assumed. Compare each long-only diagnostic group to the same price-sign baseline with identical costs.',
    normalization: { lookbackMs: 48 * 3600000, minimum: 96, percentile: .9 },
    relative: 'Threshold is the nonnegative past-only 90th percentile of published feature-window taker imbalance over preceding48h; require >=96 valid15m feature windows spanning>=24h. Never use future outcomes or current-window feature in threshold. Compare relative/static filters on identical history-eligible price-up/depth-positive cohort.',
    flowEvidence: 'Reused recorded-flow snapshot; fixed earlier/later chronological diagnostic split, not independent validation. Original-time publication proofs; decision/holding cadences15m/1h/4h. Complete first-trade outcome proxies within5sec, not executable quotes.',
    flowGate: '>=100/50 filtered earlier/later episodes and >=7/3 days, positive doubled-cost and same-day/price-momentum-bin matched excess adjusted lower bounds in both parts. All12 hypotheses disclosed. No selection of a winning subgroup after the fact.',
    safeguards: ['No frozen code, reports, saved candidates or states changed.', 'No reserved holdout or current prospective validation accessed.', 'No live orders, leverage, database or external data download.', 'No threshold grid, exit fitting, fake maker fills, automatic deployment or probability claims.'] };
  fs.mkdirSync(DIR); once(file, plan); once(path.join(DIR, 'plan.receipt.json'), { hash: hash(plan) }); return plan;
}
function verify(plan) {
  if (hash(plan) !== read(path.join(DIR, 'plan.receipt.json')).hash || sourceHash() !== plan.sourceHash) throw Error('Frozen lab protocol/source changed');
  const parent = read(path.join(BASE, 'btc-entry-comparison-v4/plan.json')); v4.verify(parent);
  const current = read(path.join(prospective.DIR, 'plan.json')); prospective.verify(current);
  if (hash(parent) !== plan.parentPlanHash || hash(current) !== plan.prospectivePlanHash) throw Error('Parent protocol changed');
}
function verifyStage(name, plan) {
  const file = path.join(DIR, name + '.json'), report = read(file);
  if (hash(report) !== read(file + '.receipt.json').hash || report.planHash !== hash(plan) || report.paperOnly !== true || report.reservedHoldoutConsumed !== false) throw Error('Stage receipt/scope mismatch');
  return report;
}
function save(name, plan, data) {
  const report = { at: new Date().toISOString(), symbol: 'BTCUSDT', paperOnly: true, planHash: hash(plan), reservedHoldoutConsumed: false, ...data };
  const file = path.join(DIR, name + '.json'); verify(plan); once(file, report); once(file + '.receipt.json', { hash: hash(report) }); return report;
}
function summary(rows) {
  return { ...costs.summarize(rows), meanDelayedNetBps: stats.mean(rows.map(r => r.delayedNetBps).filter(Number.isFinite)),
    note: 'Mean bps per nonoverlapping unit-cash episode, not account return or executable profit.' };
}
function boundsAndComparison(rows, pool, label, plan) {
  return { absolute: stats.weeklyInterval(rows, 'doubleCostNetBps', plan.alpha, stats.seed(label + ':absolute')),
    comparison: stats.compare(rows, pool, label, { draws: 100, alpha: plan.alpha }) };
}
function validateHistory(execution) {
  if (!execution.length || execution.at(-1).time >= Date.UTC(2025, 9, 6) / 1000) throw Error('Reserved history boundary failed');
  for (let i = 0; i < execution.length; i++) {
    const b = execution[i];
    if (b.time % 300 || i && b.time !== execution[i - 1].time + 300 || !['open', 'high', 'low', 'close', 'volume'].every(k => Number.isFinite(b[k])) || b.low <= 0 || b.volume < 0 || b.high < Math.max(b.open, b.close, b.low) || b.low > Math.min(b.open, b.close)) throw Error('Historical coverage/OHLCV invalid');
  }
}
function historicalCell(execution, frame, panel, plan) {
  const from = panel.from - plan.warmupBars * frame.seconds, lower = execution.filter(b => b.time >= from && b.time < panel.to);
  if (lower.length !== (panel.to - from) / 300 || lower[0].time !== from || lower.at(-1).time !== panel.to - 300) throw Error('Panel warmup/execution coverage incomplete');
  const bars = rules.enrich(aggregate(lower, frame.seconds)), index = new Map(lower.map(b => [b.time, b]));
  const hurdle = -costs.spotNet(1, 1, .1, 2), pool = [], funnel = { decisions: 0, rangeReclaims: 0, matureComplete: 0, structureRoomPass: 0, volatilityScalePass: 0, combinedPass: 0 };
  for (let i = plan.warmupBars; i < bars.length; i++) {
    const b = bars[i]; funnel.decisions++;
    if (!rules.reclaim(b)) continue; funnel.rangeReclaims++;
    const ep = stats.episode(b.time, frame.seconds, plan.horizonBars, b.regime, index, panel.to);
    if (!ep) continue; funnel.matureComplete++;
    const room = rules.room(b, hurdle), delayed = stats.episode(b.time + frame.seconds, frame.seconds, plan.horizonBars, b.regime, index, panel.to);
    funnel.structureRoomPass += Number(room.structureRoomBps >= room.requiredBps);
    funnel.volatilityScalePass += Number(room.volatilityScaleBps >= room.requiredBps);
    funnel.combinedPass += Number(room.pass);
    const atrBps = b.atr14 / b.close * 10000, volBin = atrBps < 10 ? 'low' : atrBps < 25 ? 'medium' : atrBps < 50 ? 'high' : 'very-high';
    pool.push({ ...ep, ...costs.spotViews(index.get(ep.entryTime).open, index.get(ep.exitTime).open), day: Math.floor(ep.entryTime / 86400),
      stratum: ep.week + ':' + b.regime + ':' + volBin, roomPassed: room.pass,
      delayedNetBps: delayed ? costs.spotViews(index.get(delayed.entryTime).open, index.get(delayed.exitTime).open).netBps : null });
  }
  const filtered = stats.nonoverlap(pool.filter(r => r.roomPassed));
  return { timeframe: frame.name, panel: panel.id, from: panel.from, to: panel.to, funnel, baseline: summary(stats.nonoverlap(pool)), filtered: summary(filtered), pool, rows: filtered };
}
function historical(plan) {
  const input = read(path.join(BASE, 'btc-fixed-history-v1/4h/input.json'));
  if (hash(input) !== plan.historicalInputHash) throw Error('Historical input hash mismatch'); validateHistory(input.execution);
  const cells = [];
  for (const frame of plan.timeframes) for (const panel of plan.panels) cells.push(historicalCell(input.execution, frame, panel, plan));
  const models = plan.timeframes.map(frame => {
    const matching = cells.filter(c => c.timeframe === frame.name), rows = matching.flatMap(c => c.rows), pool = matching.flatMap(c => c.pool);
    const inference = boundsAndComparison(rows, pool, 'cost-room-' + frame.name, plan), failures = [];
    if (rows.length < 100 || matching.some(c => c.rows.length < 20)) failures.push('insufficient_panel_samples');
    if (matching.filter(c => c.filtered.netBps > 0).length < 3) failures.push('unstable_after_cost_panels');
    if (!(inference.absolute.lower > 0)) failures.push('no_positive_double_cost_lower_bound');
    if (!inference.comparison.available || !(inference.comparison.excessInterval.lower > 0)) failures.push('no_incremental_room_filter_lower_bound');
    return { name: `Btc${frame.name}CostAwareRangeReclaimScreenV1`, timeframe: frame.name, baseline: summary(stats.nonoverlap(pool)), filtered: summary(rows),
      inference, failures, eligibleForFreshProtocolReview: failures.length === 0 };
  });
  return { evidence: 'REUSED_HISTORICAL_DEVELOPMENT_ONLY', inputHash: plan.historicalInputHash, executionCoverage: { first: input.execution[0].time, last: input.execution.at(-1).time, bars: input.execution.length, stepSeconds: 300 },
    cells: cells.map(({ pool, rows, ...cell }) => cell), models,
    caveats: ['Fixed open-to-open screening, no protective-stop/portfolio simulation; not a deployment-ready tactic.', 'Structure/ATR scale is known at the signal close; next-open gaps and delayed entry may erase room.', 'Gross and cost-adjusted returns use identical cohorts. All panels reused; positive results still need a new future protocol.'] };
}
function flowInput(plan) {
  const folder = path.join(followup.DIR, 'checkpoints'), report = read(path.join(folder, plan.snapshotKey + '.json'));
  const input = read(path.join(folder, plan.snapshotKey + '-input.json'));
  if (hash(report) !== plan.flowReportHash || hash(input) !== plan.flowInputHash || input.asOfMs >= read(path.join(prospective.DIR, 'plan.json')).validationStart || input.asOfMs > Date.now()) throw Error('Recorded flow receipt/time failed');
  return input;
}
function flowFeatures(input) {
  const opportunities = input.assessment.rows.filter(r => r.minute + M <= input.asOfMs && r.minute % (15 * M) === 0).map(r => ({ decisionTimeMs: r.minute }));
  const joins = quality.joinSpotExecutionOpportunities({ assessment: input.assessment, opportunities, availabilityByMinuteMs: input.availabilityByMinuteMs, windowMinutes: 16, lagMinutes: 1, maxAgeMs: 20 * M });
  return joins.filter(j => j.accepted).flatMap(j => { const f = edge.features(j.minutes); return f ? [{ decisionTime: j.decisionTimeMs, ...f }] : []; }).sort((a, b) => a.decisionTime - b.decisionTime);
}
function flowEpisodes(input, plan) {
  const features = flowFeatures(input), index = new Map(input.assessment.rows.map(r => [r.minute, r])), rows = [];
  for (const frame of plan.timeframes) for (const f of features) {
    if (f.decisionTime % (frame.seconds * 1000)) continue;
    const o = edge.outcome(f.decisionTime, frame.seconds / 60, index, input.asOfMs); if (!o) continue;
    const day = Math.floor(o.entryTime / DAY), bin = Math.abs(f.priceMomentumBps) < 5 ? 'small' : Math.abs(f.priceMomentumBps) < 15 ? 'medium' : 'large';
    rows.push({ ...f, ...o, ...costs.spotViews(index.get(o.entryTime).open, index.get(o.exitTime).open), timeframe: frame.name, day, week: day, stratum: day + ':' + bin });
  }
  return { features, rows };
}
function flowCell(pool, selected, label, part, plan) {
  const actual = stats.nonoverlap(selected), inference = boundsAndComparison(actual, pool, label, plan), s = summary(actual), failures = [];
  if (s.count < (part === 'earlier' ? 100 : 50) || s.days < (part === 'earlier' ? 7 : 3)) failures.push('insufficient_episodes_or_days');
  if (!(inference.absolute.lower > 0)) failures.push('no_positive_double_cost_lower_bound');
  if (!inference.comparison.available || !(inference.comparison.excessInterval.lower > 0)) failures.push('no_incremental_lower_bound');
  return { part, baseline: summary(stats.nonoverlap(pool)), filtered: s, inference, failures };
}
function partRows(rows, part, plan) {
  return rows.filter(r => part === 'earlier' ? r.exitTime < plan.flowCutTime : r.entryTime >= plan.flowCutTime);
}
function response(plan, input, built) {
  const models = [];
  for (const frame of plan.timeframes) for (const group of ['buy-pressure-price-rising', 'buy-pressure-price-not-rising']) {
    const rows = built.rows.filter(r => r.timeframe === frame.name), parts = ['earlier', 'later'].map(part => {
      const pool = partRows(rows, part, plan).filter(r => group === 'buy-pressure-price-rising' ? r.priceMomentumBps > 0 : r.priceMomentumBps <= 0);
      return flowCell(pool, pool.filter(r => rules.priceResponse(r) === group), frame.name + '-' + group + '-' + part, part, plan);
    });
    models.push({ name: `Btc${frame.name}BuyPressure${group === 'buy-pressure-price-rising' ? 'Rising' : 'NotRising'}ScreenV1`, timeframe: frame.name, group, parts,
      eligibleForFreshProtocolReview: parts.every(p => !p.failures.length) });
  }
  return { evidence: 'REUSED_RECORDED_FLOW_DESCRIPTIVE_SPLIT', inputHash: plan.flowInputHash, asOfMs: input.asOfMs, acceptedFeatureWindows: built.features.length, models,
    caveats: ['A taker/price quadrant does not identify which side will win or prove absorption.', 'Long-only first-trade proxies, not executable fills; no inverse/short rule inferred from a negative result.', 'Bootstrap blocks are UTC days, not calendar weeks; same-day/price-bin matching.'] };
}
function relative(plan, input, built) {
  const normalization = new Map(built.features.map(f => [f.decisionTime, rules.relativeThreshold(built.features, f.decisionTime, plan.normalization)]));
  const models = plan.timeframes.map(frame => {
    const all = built.rows.filter(r => r.timeframe === frame.name && r.priceMomentumBps >= 0 && r.depthImbalance > 0);
    const parts = ['earlier', 'later'].map(part => {
      const candidates = partRows(all, part, plan), pool = candidates.filter(r => normalization.get(r.decisionTime).ready);
      const selected = pool.filter(r => r.takerImbalance >= normalization.get(r.decisionTime).threshold);
      return { ...flowCell(pool, selected, 'relative-' + frame.name + '-' + part, part, plan),
        historyEligible: pool.length, insufficientReferenceHistory: candidates.length - pool.length,
        staticPressureSameCohort: summary(stats.nonoverlap(pool.filter(r => r.takerImbalance >= .5))) };
    });
    return { name: `Btc${frame.name}PastOnlyRelativePressureScreenV1`, timeframe: frame.name, parts, eligibleForFreshProtocolReview: parts.every(p => !p.failures.length) };
  });
  return { evidence: 'REUSED_RECORDED_FLOW_DESCRIPTIVE_SPLIT', inputHash: plan.flowInputHash, asOfMs: input.asOfMs, normalization: plan.normalization,
    referenceReadyFeatureWindows: [...normalization.values()].filter(r => r.ready).length,
    thresholds: built.features.filter(f => normalization.get(f.decisionTime).ready).map(f => ({ decisionTime: f.decisionTime, ...normalization.get(f.decisionTime) })), models,
    caveats: ['Percentile uses only prior originally-published feature observations, never outcomes or the current window.', 'Static and relative pressure compare the identical history-eligible baseline; a higher entry count is not evidence of a better edge.', 'No percentile/window grid or parameter selection is performed.'] };
}
function recommendations(stages) {
  const passed = stages.flatMap(s => s.models.filter(m => m.eligibleForFreshProtocolReview).map(m => m.name));
  return { passedScreens: passed, decision: passed.length ? 'PROPOSE_SEPARATE_FUTURE_PROTOCOL_REVIEW_ONLY' : 'NO_NEW_STRATEGY_QUALIFIED',
    nextIdea: 'Separate opportunity quality from fillability: prospectively record executable bid/ask and depth/latency for fixed small paper notional sizes. This could replace assumed slippage with a measured cost envelope, but cannot repair negative gross returns.',
    doNotDo: ['Do not tune exits before a stable after-cost entry edge.', 'Do not lower fees, relabel reused history as validation, reverse a failed signal, or choose the best retrospective subgroup.', 'Do not alter the current six-cell prospective protocol or open its validation early.'],
    additionalExperimentStarted: false, strategyPromoted: false };
}
function main() {
  if (process.argv.length > 2) throw Error('No arguments accepted');
  const plan = prepare(); verify(plan);
  if (fs.existsSync(path.join(DIR, 'report.json'))) {
    const report = verifyStage('report', plan), stages = report.sequence.map(name => verifyStage(name, plan));
    if (hash(stages.map(hash)) !== hash(report.stageHashes)) throw Error('Completed lab stage hash changed');
    console.log('Completed three-step lab preserved'); return;
  }
  const lock = path.join(DIR, 'worker.lock'); once(lock, { pid: process.pid });
  try {
    for (const name of fs.readdirSync(DIR).filter(n => n.endsWith('.started.json'))) if (!fs.existsSync(path.join(DIR, name.replace('.started.json', '.json')))) throw Error('Interrupted lab stage requires audit: ' + name);
    const stageNames = ['01-cost-structure', '02-price-response', '03-relative-pressure'], results = [];
    let input, built;
    for (let i = 0; i < stageNames.length; i++) {
      const name = stageNames[i];
      if (fs.existsSync(path.join(DIR, name + '.json'))) { results.push(verifyStage(name, plan)); continue; }
      once(path.join(DIR, name + '.started.json'), { at: new Date().toISOString(), planHash: hash(plan) });
      fs.writeFileSync(path.join(DIR, 'status.json'), JSON.stringify({ at: new Date().toISOString(), phase: name, paperOnly: true, symbol: 'BTCUSDT' }));
      if (i > 0 && !input) { input = flowInput(plan); built = flowEpisodes(input, plan); }
      const data = i === 0 ? historical(plan) : i === 1 ? response(plan, input, built) : relative(plan, input, built);
      results.push(save(name, plan, data));
      console.log(JSON.stringify({ stage: name, models: data.models.map(m => ({ name: m.name, eligible: m.eligibleForFreshProtocolReview })) }));
    }
    const report = save('report', plan, { sequence: stageNames, stageHashes: results.map(hash), recommendations: recommendations(results),
      validation: 'EXPLORATORY_ONLY_NOT_INDEPENDENT_VALIDATION', strategyExperimentStarted: false });
    fs.writeFileSync(path.join(DIR, 'status.json'), JSON.stringify({ at: new Date().toISOString(), phase: 'complete', paperOnly: true, symbol: 'BTCUSDT', review: report.recommendations.decision }));
    console.log(JSON.stringify(report.recommendations));
  } finally { fs.unlinkSync(lock); }
}
if (require.main === module) { try { main(); } catch (e) {
  if (fs.existsSync(DIR) && e.code !== 'EEXIST') fs.writeFileSync(path.join(DIR, 'status.json'), JSON.stringify({ at: new Date().toISOString(), phase: 'failed', symbol: 'BTCUSDT', paperOnly: true, error: e.message }));
  console.error(e.stack); process.exitCode = 1;
} }
module.exports = { prepare, verify, validateHistory, historicalCell, flowFeatures, flowEpisodes, response, relative, recommendations, main, DIR };
