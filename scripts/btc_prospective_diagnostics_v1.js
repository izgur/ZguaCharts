const fs = require('fs'), path = require('path'), crypto = require('crypto');
const prospective = require('./btc_prospective_flow_v1');
const quality = require('./btc_spot_execution_quality'), edge = require('./btc_spot_flow_edge_audit');
const stats = require('./btc_entry_quality_metrics'), costs = require('./btc_research_cost_views');
const MINUTE = 60000, DAY = 86400000;
const DIR = path.resolve(__dirname, '../reports/research-campaigns/btc-prospective-diagnostics-v1');
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file));
const once = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2), { flag: 'wx' });
function checkSnapshot(snapshot, plan) {
  const { bounds, asOfMs, assessment, availabilityByMinuteMs } = snapshot;
  if (!bounds || !Number.isSafeInteger(bounds.start) || !Number.isSafeInteger(bounds.end) || !Number.isSafeInteger(asOfMs) || bounds.start !== plan.developmentStart || bounds.end < bounds.start || bounds.end > plan.developmentEnd || bounds.end > asOfMs) throw Error('Development-only snapshot boundaries required');
  if ((bounds.end - bounds.start) / MINUTE > 100000) throw Error('Development minute bound exceeded');
  if (!Array.isArray(assessment?.rows) || assessment.rows.length > 100000 || !availabilityByMinuteMs || typeof availabilityByMinuteMs !== 'object') throw Error('Invalid/bounded diagnostic input');
  const index = new Map();
  for (const row of assessment.rows) {
    if (!Number.isSafeInteger(row.minute) || row.minute % MINUTE || index.has(row.minute)) throw Error('Invalid or duplicate snapshot minute');
    if (row.minute >= plan.validationStart) throw Error('Validation observations are not diagnostic input');
    if (row.minute < bounds.start - 17 * MINUTE || row.minute + MINUTE > bounds.end) throw Error('Observation outside frozen snapshot bounds');
    index.set(row.minute, row);
  }
  return index;
}
function segments(start, end, predicate) {
  const out = []; let from = null;
  for (let t = start; t < end; t += MINUTE) {
    if (predicate(t)) { if (from === null) from = t; }
    else if (from !== null) { out.push({ start: from, endExclusive: t, minutes: (t - from) / MINUTE }); from = null; }
  }
  if (from !== null) out.push({ start: from, endExclusive: end, minutes: (end - from) / MINUTE });
  return out;
}
function coverage(snapshot, plan) {
  const index = checkSnapshot(snapshot, plan), start = snapshot.bounds.start, end = Math.floor(snapshot.bounds.end / MINUTE) * MINUTE;
  const complete = t => index.get(t)?.quality === 'complete' && index.get(t)?.partial === false;
  const proven = t => {
    const r = index.get(t), available = snapshot.availabilityByMinuteMs[t];
    return complete(t) && r.aggregateRecordCount === 1 && Number.isSafeInteger(available) && available >= Math.max(t + MINUTE, r.lastReceiveTime, r.lastBookReceiveTime) && available <= snapshot.asOfMs;
  };
  const counts = { expectedClosedMinutes: Math.max(0, (end - start) / MINUTE), observedMinutes: 0, missingMinutes: 0, partialMinutes: 0, conflictingMinutes: 0, invalidMinutes: 0, completeAggregateMinutes: 0, publicationProvenMinutes: 0, completeButUnprovenMinutes: 0 };
  const days = new Map();
  for (let t = start; t < end; t += MINUTE) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (!days.has(day)) days.set(day, { day, expectedClosedMinutes: 0, observedMinutes: 0, publicationProvenMinutes: 0 });
    const d = days.get(day), r = index.get(t); d.expectedClosedMinutes++;
    if (!r) { counts.missingMinutes++; continue; }
    counts.observedMinutes++; d.observedMinutes++;
    if (r.quality === 'conflicting') counts.conflictingMinutes++;
    else if (r.quality === 'partial' || r.partial !== false) counts.partialMinutes++;
    else if (r.quality !== 'complete') counts.invalidMinutes++;
    else {
      counts.completeAggregateMinutes++;
      if (proven(t)) { counts.publicationProvenMinutes++; d.publicationProvenMinutes++; }
      else counts.completeButUnprovenMinutes++;
    }
  }
  const windows = segments(start, end, proven), gaps = segments(start, end, t => !proven(t));
  const frames = plan.timeframes.map(frame => {
    let scheduledClosedBars = 0, fullyProvenBars = 0;
    for (let t = Math.ceil(start / (frame.minutes * MINUTE)) * frame.minutes * MINUTE; t + frame.minutes * MINUTE <= end; t += frame.minutes * MINUTE) {
      scheduledClosedBars++; let valid = true;
      for (let m = t; m < t + frame.minutes * MINUTE; m += MINUTE) if (!proven(m)) { valid = false; break; }
      fullyProvenBars += Number(valid);
    }
    return { timeframe: frame.name, scheduledClosedBars, fullyProvenBars, note: 'Aligned coverage bars, not trades, distinct days or entry opportunities.' };
  });
  return { ...counts, publicationCoveragePct: counts.expectedClosedMinutes ? 100 * counts.publicationProvenMinutes / counts.expectedClosedMinutes : null,
    dayEquivalents: counts.publicationProvenMinutes / 1440, fullyCoveredUtcDays: [...days.values()].filter(d => d.expectedClosedMinutes === 1440 && d.publicationProvenMinutes === 1440).length,
    days: [...days.values()], uninterruptedWindows: windows, longestUninterruptedMinutes: Math.max(0, ...windows.map(w => w.minutes)),
    gaps: gaps.sort((a, b) => b.minutes - a.minutes).slice(0, 20), gapCount: gaps.length, frames,
    note: 'Publication-proven coverage does not imply independent samples or executable fills. Warmup is excluded from denominators. Missing minutes are never imputed.' };
}
function funnel(snapshot, plan) {
  const index = checkSnapshot(snapshot, plan), { start, end } = snapshot.bounds;
  return plan.timeframes.map(frame => {
    const step = frame.minutes * MINUTE, scheduled = [];
    for (let t = Math.ceil(start / step) * step; t < end; t += step) {
      if (scheduled.length >= 100000) throw Error('Decision count bound exceeded');
      scheduled.push({ opportunityId: frame.name + ':' + t, decisionTimeMs: t });
    }
    const joins = quality.joinSpotExecutionOpportunities({ assessment: snapshot.assessment, opportunities: scheduled, availabilityByMinuteMs: snapshot.availabilityByMinuteMs, windowMinutes: 16, lagMinutes: 1, maxAgeMs: 20 * MINUTE });
    const n = { scheduledDecisions: scheduled.length, decisionMinutePresent: 0, featureWindowAccepted: 0, validFeatures: 0, matureOutcome: 0, completeOutcome: 0, alignedOutcome: 0 };
    const failures = {}, rows = [], featureRows = [];
    const fail = reason => { failures[reason] = (failures[reason] || 0) + 1; };
    for (const j of joins) {
      const t = j.decisionTimeMs;
      if (!index.has(t)) { fail('decision_minute_missing'); continue; }
      n.decisionMinutePresent++;
      if (!j.accepted) { fail('feature:' + j.rejectionReason); continue; }
      n.featureWindowAccepted++;
      const f = edge.features(j.minutes);
      if (!f) { fail('invalid_flow_features'); continue; }
      n.validFeatures++; featureRows.push(f);
      if (t + frame.minutes * MINUTE + MINUTE > end) { fail('outcome_not_yet_mature'); continue; }
      n.matureOutcome++;
      let complete = true;
      for (let m = t; m <= t + frame.minutes * MINUTE; m += MINUTE) {
        const row = index.get(m); if (!row || row.quality !== 'complete' || row.partial !== false) { complete = false; break; }
      }
      if (!complete) { fail('outcome_missing_or_incomplete'); continue; }
      n.completeOutcome++;
      const o = edge.outcome(t, frame.minutes, index, snapshot.asOfMs);
      if (!o) { fail('entry_or_exit_proxy_not_aligned'); continue; }
      n.alignedOutcome++;
      rows.push({ ...f, ...o, ...costs.spotViews(index.get(o.entryTime).open, index.get(o.exitTime).open), day: Math.floor(t / DAY) });
    }
    if (Object.values(failures).reduce((a, b) => a + b, 0) + rows.length !== scheduled.length) throw Error('Funnel accounting failed');
    function conditionCounts(cohort, rule) {
      const momentum = cohort.filter(r => prospective.selectRule(r, rule));
      const taker = momentum.filter(r => r.takerImbalance >= plan.thresholds.takerImbalance);
      const depth = taker.filter(r => r.depthImbalance > plan.thresholds.depthImbalance);
      return { cohort: cohort.length, momentumPass: momentum.length, takerPassAfterMomentum: taker.length, depthPassAfterTaker: depth.length,
        independentWithinMomentum: { takerPass: taker.length, depthPass: momentum.filter(r => r.depthImbalance > plan.thresholds.depthImbalance).length },
        rejectedMomentum: cohort.length - momentum.length, rejectedTaker: momentum.length - taker.length, rejectedDepth: taker.length - depth.length };
    }
    const rules = plan.rules.map(rule => {
      const pool = rows.filter(r => prospective.selectRule(r, rule));
      const filtered = stats.nonoverlap(pool.filter(r => r.takerImbalance >= plan.thresholds.takerImbalance && r.depthImbalance > plan.thresholds.depthImbalance));
      return { rule, liveFeatureEvidence: conditionCounts(featureRows, rule), evaluableOutcomeEvidence: conditionCounts(rows, rule),
        priceOnlyBaseline: costs.summarize(stats.nonoverlap(pool)), flowFiltered: costs.summarize(filtered) };
    });
    return { timeframe: frame.name, ...n, firstFailureCounts: failures, rules,
      note: 'Sequential attribution is order-dependent. Independent counts are not extra attainable trades. Feature evidence need not have a mature outcome; profitability cohorts do.' };
  });
}
function diagnose(snapshot, plan, report) {
  const result = { coverage: coverage(snapshot, plan), funnels: funnel(snapshot, plan) };
  const built = prospective.buildRows(snapshot.assessment, snapshot.availabilityByMinuteMs, snapshot.asOfMs, plan, snapshot.bounds);
  for (const frame of result.funnels) {
    if (frame.alignedOutcome !== built.rows.filter(r => r.timeframe === frame.timeframe).length) throw Error('Diagnostic/frozen cohort count mismatch');
    if (report) for (const rule of frame.rules) {
      const saved = report.results.find(r => r.intendedTimeframe === frame.timeframe && r.rule === rule.rule);
      if (!saved || saved.filtered.count !== rule.flowFiltered.count || saved.baseline.count !== rule.priceOnlyBaseline.count) throw Error('Saved result/cohort mismatch');
      for (const key of ['grossBps', 'bybitFeesOnlyBps', 'netBps']) {
        const a = saved.filtered[key], b = rule.flowFiltered[key];
        if (a !== b && (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) > 1e-8)) throw Error('Gross/net reproduction mismatch');
      }
    }
  }
  return result;
}
function markdown(report) {
  const c = report.coverage, pct = value => value === null ? '-' : (value / 100).toFixed(4) + '%';
  const lines = ['# BTC Prospective Development Diagnostics', '', `Snapshot: ${new Date(report.asOfMs).toISOString()}; source ${report.key}.`,
    '', `Publication-proven: ${c.publicationProvenMinutes}/${c.expectedClosedMinutes} minutes (${c.publicationCoveragePct?.toFixed(2) ?? '-'}%).`,
    `Missing: ${c.missingMinutes}; partial: ${c.partialMinutes}; longest proven uninterrupted window: ${c.longestUninterruptedMinutes} minutes.`,
    `Full UTC days: ${c.fullyCoveredUtcDays}; minute-based day equivalents: ${c.dayEquivalents.toFixed(3)} (not independent days).`, '',
    '| Frame | Scheduled | Decision Present | Features Valid | Mature | Outcome Complete | Proxy Aligned |', '|---|---:|---:|---:|---:|---:|---:|'];
  for (const f of report.funnels) lines.push(`| ${f.timeframe} | ${f.scheduledDecisions} | ${f.decisionMinutePresent} | ${f.validFeatures} | ${f.matureOutcome} | ${f.completeOutcome} | ${f.alignedOutcome} |`);
  lines.push('', '| Frame / Rule | Evaluable | Momentum | Taker | Depth | Nonoverlapping | Gross | Fees Only | Fees + Slippage |', '|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const f of report.funnels) for (const r of f.rules) {
    const e = r.evaluableOutcomeEvidence, s = r.flowFiltered;
    lines.push(`| ${f.timeframe} ${r.rule} | ${e.cohort} | ${e.momentumPass} | ${e.takerPassAfterMomentum} | ${e.depthPassAfterTaker} | ${s.count} | ${pct(s.grossBps)} | ${pct(s.bybitFeesOnlyBps)} | ${pct(s.netBps)} |`);
  }
  lines.push('', 'Spot reference fees: 0.1% per side; net additionally assumes 2bps slippage per side. Actual account fees/fills unverified.',
    'Empty cohorts are unavailable, not zero profit. Coverage and gate attribution do not authorize tuning or promotion.', 'Validation and reserved holdouts were not read. Original frozen reports and code were not changed.');
  return lines.join('\n') + '\n';
}
function main() {
  if (process.argv.length > 2) throw Error('No arguments accepted; development snapshots only');
  const plan = read(path.join(prospective.DIR, 'plan.json')); prospective.verify(plan);
  const names = fs.readdirSync(prospective.DIR).filter(n => /^development-(?:\d{4}-\d{2}-\d{2}|final)\.json$/.test(n)).sort();
  if (!names.length) { console.log(JSON.stringify({ phase: 'waiting-for-development-snapshot' })); return; }
  const key = names.at(-1).slice(0, -5), report = prospective.verifySaved(key, plan);
  if (report.stage !== 'development') throw Error('Development only');
  const snapshot = read(path.join(prospective.DIR, key + '-input.json'));
  if (snapshot.asOfMs > Date.now() || report.bounds.start !== snapshot.bounds.start || report.bounds.end !== snapshot.bounds.end) throw Error('Snapshot time mismatch');
  const sourceHash = hash(fs.readFileSync(__filename, 'utf8'));
  fs.mkdirSync(DIR, { recursive: true });
  const file = path.join(DIR, key + '.json'), receipt = file + '.receipt.json';
  if (fs.existsSync(file)) {
    const saved = read(file);
    if (hash(saved) !== read(receipt).hash || saved.sourceHash !== sourceHash || saved.inputHash !== report.inputHash) throw Error('Saved diagnostics changed; use a new diagnostic version');
    console.log(JSON.stringify({ phase: 'saved-diagnostics-preserved', file })); return;
  }
  const lock = path.join(DIR, 'worker.lock'); once(lock, { pid: process.pid });
  try {
    if (fs.existsSync(path.join(DIR, key + '.started.json'))) throw Error('Interrupted diagnostics require audit');
    once(path.join(DIR, key + '.started.json'), { at: new Date().toISOString(), inputHash: report.inputHash });
    const result = { at: new Date().toISOString(), key, asOfMs: snapshot.asOfMs, sourceHash, inputHash: report.inputHash, planHash: hash(plan),
      symbol: 'BTCUSDT', market: 'spot', paperOnly: true, diagnosticOnly: true, reservedHoldoutConsumed: false, ...diagnose(snapshot, plan, report) };
    prospective.verify(plan); once(file, result); once(receipt, { hash: hash(result) });
    fs.writeFileSync(path.join(DIR, key + '.md'), markdown(result), { flag: 'wx' });
    console.log(JSON.stringify({ phase: 'diagnostics-complete', file, coverage: result.coverage, funnels: result.funnels.map(f => ({ timeframe: f.timeframe, scheduled: f.scheduledDecisions, aligned: f.alignedOutcome, failures: f.firstFailureCounts, rules: f.rules })) }));
  } finally { fs.unlinkSync(lock); }
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { checkSnapshot, segments, coverage, funnel, diagnose, markdown, main, DIR };
