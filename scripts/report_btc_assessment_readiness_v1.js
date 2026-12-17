'use strict';
const fs = require('node:fs'), path = require('node:path');
const P = require('./btc_plan1_policy_v1'), original = require('./btc_prospective_flow_v1');
const event = require('./btc_event_flow_protocol_v1'), {disableNetwork} = require('./btc_plan1_v1');
const ROOT = path.resolve(__dirname, '..'), BASE = path.join(ROOT, 'reports/research-campaigns');
const DIR = path.join(BASE, 'btc-assessment-readiness-v1');
const hash = P.objectHash;
function checked(file, legacyRawHash = false) {
  const raw = fs.readFileSync(file), value = JSON.parse(raw), receipt = JSON.parse(fs.readFileSync(file + '.receipt.json'));
  if (receipt.hash !== hash(value) && receipt.sha256 !== P.hash(raw) && !(legacyRawHash && receipt.hash === P.hash(raw))) throw Error('Receipt mismatch: ' + path.basename(file));
  return value;
}
function developmentName(names, plan, now) {
  const allowed = names.filter(n => {
    if (n === 'development-final.json') return now >= plan.developmentEnd;
    const m = n.match(/^development-(\d{4}-\d{2}-\d{2})\.json$/);
    if (!m) return false;
    const day = Date.parse(m[1] + 'T00:00:00Z');
    return Number.isFinite(day) && day >= plan.developmentStart && day < plan.developmentEnd && day <= now;
  }).sort();
  if (!allowed.length) throw Error('No saved development result');
  return allowed.at(-1);
}
function timestampName(name) {
  const m = name.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z\.json$/);
  if (!m) return null;
  const t = Date.UTC(...m.slice(1).map(Number).map((v, i) => i === 1 ? v - 1 : v));
  if (!Number.isFinite(t)) return null;
  const canonical = new Date(t).toISOString().replace(/:/g, '-').replace('.', '-');
  return canonical + '.json' === name ? t : null;
}
function schedule(plan, key, now) {
  return {developmentEndsUtc: new Date(plan.developmentEnd).toISOString(),
    validationStartsUtc: new Date(plan.validationStart).toISOString(), assessmentDateEligibleUtc: new Date(plan.validationEnd).toISOString(),
    developmentSealStatus: now < plan.developmentEnd ? 'development-open' : key === 'development-final' ? 'sealed-snapshot-verified' : 'development-sealing-required',
    validationStatus: now < plan.validationEnd ? 'locked-no-preview' : 'date-eligible-only-assessment-not-performed',
    assessmentPerformedByThisReport: false, automaticValidationAllowed: false,
    assessmentDateLjubljana: new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Ljubljana', dateStyle: 'medium', timeStyle: 'short'}).format(plan.validationEnd)};
}
function cells(report, plan, kind) {
  if (report.results.length !== (kind === 'original' ? 6 : 3) || new Set(report.results.map(r => r.name)).size !== report.results.length) throw Error('Saved cell count/identity mismatch');
  return report.results.map(r => {
    const frame = plan.timeframes.find(f => f.name === r.intendedTimeframe);
    if (!frame || ![r.filtered.count, r.filtered.days, r.absoluteDoubleCostInterval.blocks].every(n => Number.isInteger(n) && n >= 0)) throw Error('Invalid saved cell');
    const required = kind === 'original' ? {episodes: plan.gates.developmentEpisodes, days: plan.gates.developmentDays, blocks: plan.gates.minimumBlocks,
      validationEpisodes: plan.gates.validationEpisodes, validationDays: plan.gates.validationDays} :
      {episodes: frame.developmentEpisodes, days: plan.developmentDays, blocks: plan.minimumBlocks,
        validationEpisodes: frame.validationEpisodes, validationDays: plan.validationDays};
    const values = Object.fromEntries(['grossBps', 'bybitFeesOnlyBps', 'netBps', 'euNetBps', 'doubleCostNetBps'].map(k => {
      const value = r.filtered.count ? r.filtered[k] : null;
      if (value !== null && !Number.isFinite(value)) throw Error('Invalid saved economic view');
      return [k, value];
    }));
    return {name: r.name, intendedTimeframe: r.intendedTimeframe, count: r.filtered.count, days: r.filtered.days,
      dayBlocks: r.absoluteDoubleCostInterval.blocks, ...values, required,
      episodesStillRequired: Math.max(0, required.episodes - r.filtered.count),
      daysStillRequired: Math.max(0, required.days - r.filtered.days),
      blocksStillRequired: Math.max(0, required.blocks - r.absoluteDoubleCostInterval.blocks),
      savedDevelopmentGatePass: r.passes === true, savedGateFailures: r.failures,
      strategyQualified: false};
  });
}
function study(module, kind, now, proofs) {
  const plan = JSON.parse(fs.readFileSync(path.join(module.DIR, 'plan.json'))); module.verify(plan);
  if (plan.symbol !== 'BTCUSDT' || plan.market !== 'spot' || plan.paperOnly !== true) throw Error('Plan scope mismatch');
  const name = developmentName(fs.readdirSync(module.DIR), plan, now), key = name.slice(0, -5);
  const file = path.join(module.DIR, name), report = checked(file);
  if (report.stage !== 'development' || report.symbol !== 'BTCUSDT' || report.paperOnly !== true || report.reservedHoldoutConsumed !== false ||
      report.bounds.start !== plan.developmentStart || report.bounds.end > plan.developmentEnd || report.bounds.end > now || report.bounds.end <= report.bounds.start || report.planHash !== hash(plan)) throw Error('Development snapshot scope mismatch');
  const inputFile = path.join(module.DIR, key + '-input.json'), input = JSON.parse(fs.readFileSync(inputFile));
  if (hash(input) !== report.inputHash || input.bounds.start !== report.bounds.start || input.bounds.end !== report.bounds.end ||
      input.asOfMs > now || !Number.isFinite(input.asOfMs)) throw Error('Development input receipt/time mismatch');
  if (kind === 'original') {
    const receipt = JSON.parse(fs.readFileSync(path.join(module.DIR, key + '-input.receipt.json')));
    if (receipt.hash !== report.inputHash) throw Error('Original input receipt mismatch');
  }
  proofs[path.relative(BASE, file)] = P.hash(fs.readFileSync(file));
  proofs[path.relative(BASE, inputFile)] = P.hash(fs.readFileSync(inputFile));
  const rows = kind === 'original' ? input.assessment.rows : input.rows;
  if (rows.some(r => r.minute < report.bounds.start - (kind === 'original' ? 17 * 60000 : 0) || r.minute + 60000 > report.bounds.end)) throw Error('Snapshot contains out-of-stage minute');
  let coverage;
  if (kind === 'original') {
    const file = path.join(BASE, 'btc-prospective-diagnostics-v1', name);
    if (fs.existsSync(file)) {
      const d = checked(file);
      if (d.inputHash !== report.inputHash || d.planHash !== hash(plan) || d.key !== key || d.asOfMs !== input.asOfMs || d.symbol !== 'BTCUSDT' || d.reservedHoldoutConsumed !== false) throw Error('Diagnostic linkage mismatch');
      const source = fs.readFileSync(path.join(ROOT, 'scripts/btc_prospective_diagnostics_v1.js'), 'utf8');
      if (d.sourceHash !== hash(source)) throw Error('Diagnostic source changed');
      coverage = {available: true, ...d.coverage}; proofs[path.relative(BASE, file)] = P.hash(fs.readFileSync(file));
    } else coverage = {available: false, reason: 'No saved diagnostics for selected immutable development snapshot; none recomputed.'};
  } else {
    const expected = Math.max(0, Math.floor((report.bounds.end - report.bounds.start) / 60000));
    const accepted = new Set(rows.map(r => r.minute)).size;
    if (accepted !== rows.length || accepted !== report.acceptedMinutes || accepted > expected) throw Error('Event accepted-minute count mismatch');
    coverage = {available: true, expectedClosedMinutes: expected, acceptedPublicationProvenMinutes: accepted,
      unacceptedOrAbsentMinutes: expected - accepted, acceptedCoveragePct: expected ? 100 * accepted / expected : null,
      note: 'Filtered snapshot cannot separate absence, partial, unproven or invalid exclusions. No invented breakdown.'};
  }
  return {kind, snapshotKey: key, snapshotAsOfUtc: new Date(input.asOfMs).toISOString(), snapshotAgeHours: (now - input.asOfMs) / 3600000,
    planHash: hash(plan), snapshotHash: hash(report), schedule: schedule(plan, key, now), coverage, cells: cells(report, plan, kind)};
}
function engineering(now, end, proofs) {
  const dir = path.join(BASE, 'btc-shadow-readiness-v1');
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => {
    const t = timestampName(n); return t !== null && t < end && t <= now;
  }).sort() : [];
  if (!names.length) return {available: false, reason: 'No saved pre-cutoff engineering readiness report'};
  const name = names.at(-1), file = path.join(dir, name), ready = checked(file);
  if (ready.symbol !== 'BTCUSDT' || ready.paperOnly !== true || ready.diagnosticOnly !== true || ready.reservedHoldoutConsumed !== false || ready.asOfMs >= end || ready.asOfMs > now) throw Error('Readiness scope mismatch');
  const inputFile = path.join(dir, name.slice(0, -5) + '-input.json'), input = JSON.parse(fs.readFileSync(inputFile));
  if (hash(input) !== ready.inputHash) throw Error('Readiness input mismatch');
  const stamp = timestampName(ready.executionReport);
  if (stamp === null || stamp >= end || stamp > now) throw Error('Execution report outside development');
  const executionFile = path.join(BASE, 'btc-execution-shadow-v1', ready.executionReport), execution = checked(executionFile);
  if (ready.sourceHash !== hash(fs.readFileSync(path.join(ROOT, 'scripts/btc_shadow_readiness_v1.js'), 'utf8')) ||
      execution.sourceHash !== P.hash(fs.readFileSync(path.join(ROOT, 'scripts/report_btc_execution_shadow_v1.js')))) throw Error('Engineering report source changed');
  if (hash(execution) !== ready.executionReportHash || execution.market !== 'spot' || execution.symbol !== 'BTCUSDT' ||
      execution.paperOnly !== true || execution.reservedHoldoutConsumed !== false || execution.diagnosticOnly !== true) throw Error('Execution linkage/scope mismatch');
  for (const f of [file, inputFile, executionFile]) proofs[path.relative(BASE, f)] = P.hash(fs.readFileSync(f));
  const auditNames = fs.readdirSync(BASE).filter(n => /^collector-disagreement-audit-\d{8}\.json$/.test(n)).filter(n => {
    const k = n.match(/(\d{4})(\d{2})(\d{2})\.json$/), t = Date.UTC(+k[1], +k[2] - 1, +k[3]); return t < end && t <= now;
  }).sort();
  const historicalAudits = auditNames.map(n => {
    const file = path.join(BASE, n), a = checked(file, true);
    if (a.symbol !== 'BTCUSDT' || a.paperOnly !== true || a.reservedHoldoutConsumed !== false) throw Error('Audit scope mismatch');
    proofs[n] = P.hash(fs.readFileSync(file));
    const observations = Array.isArray(a.observations) ? a.observations : [a];
    return {file: n, rootCauseConfirmed: typeof a.rootCauseConfirmed === 'boolean' ? a.rootCauseConfirmed : null,
      observations: observations.map(o => ({minute: o.minute, primaryTrades: o.primary.trades, shadowTrades: o.shadow.trades}))};
  });
  return {available: true, savedReport: name, snapshotAsOfUtc: new Date(ready.asOfMs).toISOString(),
    readyForExecutionDatasetReviewOnly: ready.readyForExecutionDataReview === true, currentWindowMismatchedMinutes: ready.mismatchCount,
    savedGateFailures: ready.failures, quoteCoveragePct: ready.quoteCoveragePct, comparableCoveragePct: ready.comparableCoveragePct,
    historicalAudits, strategyQualified: false,
    note: 'Passing engineering gates does not resolve historical disagreements, verify fills, or qualify a strategy. No live feed queried.'};
}
function markdown(r) {
  const value = x => x === null ? 'unavailable' : x.toFixed(3);
  const lines = ['# BTC Assessment Readiness', '', `Generated ${r.at}. Saved development evidence only; not a live status screen.`, '',
    'Spot reference fees 0.1%/side; modeled slippage 2 bps/side. EU sensitivity 0.25%/side. Account fees unverified.',
    'Economic values below are MEAN BASIS POINTS per episode, not total account returns.', ''];
  for (const s of r.studies) {
    lines.push(`## ${s.kind === 'original' ? 'Original Six Cells' : 'Event-Flow Three Cells'}`, '',
      `Saved snapshot: ${s.snapshotKey}; as of ${s.snapshotAsOfUtc}.`,
      `Development: ${s.schedule.developmentSealStatus}. Assessment: ${s.schedule.validationStatus}.`,
      `Assessment date eligibility: ${s.schedule.assessmentDateEligibleUtc} (${s.schedule.assessmentDateLjubljana} Europe/Ljubljana).`, '',
      '| Cell | N / Required | Days / Required | Blocks / Required | Gross bps | Fees Only bps | Net bps | Double-Cost Net bps | Saved Failures |',
      '|---|---:|---:|---:|---:|---:|---:|---:|---|');
    for (const c of s.cells) lines.push(`| ${c.name} | ${c.count}/${c.required.episodes} | ${c.days}/${c.required.days} | ${c.dayBlocks}/${c.required.blocks} | ${value(c.grossBps)} | ${value(c.bybitFeesOnlyBps)} | ${value(c.netBps)} | ${value(c.doubleCostNetBps)} | ${c.savedGateFailures.join(', ') || 'none; development gate only'} |`);
    lines.push('', 'Coverage: ' + (s.kind === 'original' && s.coverage.available ? `${s.coverage.publicationProvenMinutes}/${s.coverage.expectedClosedMinutes} publication-proven; ${s.coverage.missingMinutes} missing; ${s.coverage.partialMinutes} partial; ${s.coverage.completeButUnprovenMinutes} complete but unproven.` :
      s.kind === 'event' ? `${s.coverage.acceptedPublicationProvenMinutes}/${s.coverage.expectedClosedMinutes} accepted/proven; ${s.coverage.unacceptedOrAbsentMinutes} unaccepted or absent (cause breakdown unavailable).` : s.coverage.reason), '');
  }
  lines.push('## Engineering Evidence', '', r.engineering.available ? `Latest pre-cutoff engineering report: ${r.engineering.savedReport}. Dataset-review gate ${r.engineering.readyForExecutionDatasetReviewOnly ? 'passed' : 'not passed'}; current window disagreements ${r.engineering.currentWindowMismatchedMinutes}. Historical audited disagreements remain listed separately in JSON.` : r.engineering.reason,
    '', '## Handoff', '',
    'At November 24 UTC use only the existing development checkpoints to seal each study. This report does not invoke them.',
    'Original validation remains locked until December 15 UTC; event validation until December 30 at 23:00 UTC. Date eligibility is not permission for this reporter to assess validation.',
    'Collection authorization ends December 30 at 23:00 UTC. No automatic extension, trading promotion, tuning or additional benchmark variation.',
    'Sample deficits are not forecasts or permission to weaken gates. Empty cohorts are unavailable, not zero profit.',
    'Boundary fixture tests use virtual journals/files only. All actual reports, candidates and frozen sources remain unchanged.');
  return lines.join('\n');
}
async function main() {
  if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 2) throw Error('Local-only development report, no arguments');
  disableNetwork();
  const now = Date.now(), proofs = {}, studies = [study(original, 'original', now, proofs), study(event, 'event', now, proofs)];
  const engineeringEvidence = engineering(now, Math.min(...studies.map(s => Date.parse(s.schedule.developmentEndsUtc))), proofs);
  const boundaryFixtures = await require('../tests/btc_assessment_readiness_v1').boundaryFixtures();
  const reportUnitTests = require('../tests/btc_assessment_readiness_v1').reportUnits();
  const sources = Object.fromEntries(['scripts/report_btc_assessment_readiness_v1.js', 'tests/btc_assessment_readiness_v1.js', 'docs/btc-assessment-readiness-v1.md'].map(f => [f, P.hash(fs.readFileSync(path.join(ROOT, f)))]));
  const identity = hash({day: new Date(now).toISOString().slice(0, 10), proofs, sources, plans: studies.map(s => s.planHash)});
  fs.mkdirSync(DIR, {recursive: true});
  P.lock(DIR, () => {
    const name = 'assessment-' + new Date(now).toISOString().slice(0, 10) + '-' + identity.slice(0, 12);
    const file = path.join(DIR, name + '.json');
    if (fs.existsSync(file)) {
      const saved = checked(file), receipt = checked(path.join(DIR, name + '-completion.json'));
      if (saved.identity !== identity || hash(saved) !== receipt.reportHash || P.hash(fs.readFileSync(path.join(DIR, name + '.md'))) !== receipt.markdownHash) throw Error('Saved readiness report changed');
      console.log(JSON.stringify({phase: 'preserved', file})); return;
    }
    fs.writeFileSync(path.join(DIR, name + '.started.json'), JSON.stringify({at: new Date(now).toISOString(), identity}), {flag: 'wx'});
    const report = {at: new Date(now).toISOString(), identity, symbol: 'BTCUSDT', market: 'spot', paperOnly: true,
      diagnosticOnly: true, developmentOnly: true, validationRead: false, reservedHoldoutConsumed: false,
      strategyQualified: false, validationAssessed: false, benchmarkSequenceRemainsClosed: true,
      costs: {globalSpotFeePctPerSide: .1, slippageBpsPerSide: 2, euFeeSensitivityPctPerSide: .25, actualAccountVerified: false},
      sources, inputArtifactHashes: proofs, studies, engineering: engineeringEvidence, boundaryFixtures, reportUnitTests,
      collectionEndsUtc: '2026-12-30T23:00:00Z', nextActions: ['Preserve collection within the unchanged authorization.',
        'At Nov24 seal development through the existing checkpoint runners; do not retune or preview validation.',
        'Review historical collector disagreements separately without rewriting evidence.',
        'At each assessment date eligibility verify development is sealed before any separately authorized assessment.']};
    P.writeOnce(DIR, name + '.json', report);
    fs.writeFileSync(path.join(DIR, name + '.md'), markdown(report), {flag: 'wx'});
    P.writeOnce(DIR, name + '-completion.json', {identity, reportHash: hash(report), markdownHash: P.hash(fs.readFileSync(path.join(DIR, name + '.md')))});
    console.log(JSON.stringify({phase: 'saved', file, markdown: path.join(DIR, name + '.md'), snapshots: studies.map(s => s.snapshotKey),
      developmentGatePasses: studies.flatMap(s => s.cells).filter(c => c.savedDevelopmentGatePass).length,
      boundaryFixturesPassed: boundaryFixtures.passed, validationRead: false, strategyQualified: false}));
  });
}
module.exports = {developmentName, timestampName, schedule, cells, markdown};
if (require.main === module) main().catch(e => { console.error(e.stack); process.exitCode = 1; });
