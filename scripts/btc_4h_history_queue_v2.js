'use strict';
const fs = require('node:fs'), path = require('node:path'), {spawnSync} = require('node:child_process');
const P = require('./btc_plan1_policy_v1'), R = require('./btc_4h_history_queue_rules_v1'), S = require('./btc_4h_research_pilot_statistics_v1');
const {engineHash, disableNetwork} = require('./btc_plan1_v1'), {runOptions} = require('./btc_4h_episode_study_v1');
const ROOT = path.resolve(__dirname, '..'), BASE = path.join(ROOT, 'reports/research-campaigns');
const DIR = path.join(BASE, 'btc-4h-history-queue-v2'), OLD = path.join(BASE, 'btc-plan1-4h-v1');
const ENGINE = path.join(DIR, 'engine'), INPUT = path.join(BASE, 'btc-fixed-history-v1/4h/input.json');
const END = Date.parse('2026-12-30T23:00:00Z');
const SOURCES = ['scripts/btc_4h_history_queue_v2.js', 'scripts/btc_4h_history_queue_rules_v1.js', 'scripts/btc_4h_research_pilot_statistics_v1.js',
  'tests/btc_4h_history_queue_v2.js', 'docs/btc-4h-history-queue-v2.md', 'scripts/btc_plan1_policy_v1.js', 'scripts/btc_plan1_v1.js',
  'scripts/btc_4h_episode_study_v1.js', 'scripts/btc_4h_trade_diagnostics_math_v1.js', 'tests/btc_plan1_v1.js'];
function priorHistory(){return Object.fromEntries(['btc-plan1-4h-v1','btc-4h-episode-v1','btc-4h-aligned-exit-v1','btc-4h-research-pilot-v1','btc-4h-time-cap-v1'].map(n=>[n,P.objectHash(P.verified(path.join(BASE,n),'completion.json'))]));}
function repairAudit(){const d=path.join(BASE,'btc-4h-history-queue-repair-20261204'),a=P.verified(d,'audit.json');for(const[n,h]of Object.entries(a.files))if(P.hash(fs.readFileSync(path.join(ROOT,a.originalDirectory,n)))!==h)throw Error('PreservedV1 evidence changed');if(a.failedAttemptCount!==1||a.candidateMarketCellsScored!==0)throw Error('Repair scope changed');const p=P.verified(path.join(ROOT,a.originalDirectory),'plan.json');if(P.objectHash(p)!==a.originalPlanHash)throw Error('OriginalV1 plan changed');for(const[n,h]of Object.entries(p.sources))if(P.hash(fs.readFileSync(path.join(ROOT,n)))!==h)throw Error('OriginalV1 frozen source changed');return a;}
function workerAllowed(job,spec){return Object.keys(job).sort().join(',')==='scenario,spec'&&[spec.id,spec.control,R.BREAKOUT].includes(job.spec);}
const pins = () => Object.fromEntries(SOURCES.map(n => [n, P.hash(fs.readFileSync(path.join(ROOT, n)))]));
function parent() {
  const p = P.verified(OLD, 'plan.json'), done = P.verified(OLD, 'completion.json');
  if (p.symbol !== 'BTCUSDT' || p.market !== 'spot' || p.timeframe !== '4h' || p.from !== P.FROM || p.toExclusive !== P.END || done.planHash !== P.objectHash(p)) throw Error('Parent scope changed');
  for (const [n, h] of Object.entries(p.sources)) if (P.hash(fs.readFileSync(path.join(ROOT, n))) !== h) throw Error('Parent source changed');
  for (const [n, h] of Object.entries(done.files)) if (P.hash(fs.readFileSync(path.join(OLD, n))) !== h) throw Error('Parent completion changed');
  if (engineHash(path.join(OLD, 'engine')) !== p.engineHash || P.hash(fs.readFileSync(INPUT)) !== p.inputHash) throw Error('Parent input/engine changed');
  return p;
}
function verify() {
  const p = P.verified(DIR, 'plan.json'), old = parent(), registration = P.verified(DIR, 'registration.json'), admission = P.verified(DIR, 'admission.json');
  if (p.registrationHash !== P.objectHash(registration) || P.objectHash(p.priorHistory)!==P.objectHash(priorHistory()) || p.repairAuditHash!==P.objectHash(repairAudit()) || p.parentPlanHash !== P.objectHash(old) ||
      P.objectHash(p.sources) !== P.objectHash(pins()) || p.engineHash !== engineHash(ENGINE) || p.inputHash !== old.inputHash ||
      p.admissionHash !== P.objectHash(admission) || !admission.units.passed || !admission.engine.passed ||
      P.objectHash(p.queue) !== P.objectHash(R.SPECS) || P.objectHash(p.scenarios) !== P.objectHash(P.SCENARIOS)) throw Error('Pilot identity changed');
  return p;
}
function prepare() {
  if (fs.existsSync(path.join(DIR, 'plan.json'))) { verify(); console.log('Registered pilot preserved'); return; }
  if (fs.existsSync(path.join(DIR, 'prepare.started.json'))) throw Error('Interrupted preparation requires audit');
  const old = parent(), units = require('../tests/btc_4h_history_queue_v2').units();
  const registration = {version: 'btc-4h-history-queue-v2', at: new Date().toISOString(), symbol: 'BTCUSDT', timeframe: '4h', market: 'spot',
    paperOnly: true, developmentOnly: true, repairAuditHash:P.objectHash(repairAudit()), inheritedFailedAttempts:1, priorHistory: priorHistory(), parentPlanHash: P.objectHash(old), sources: pins(), inputHash: old.inputHash,
    from: P.FROM, toExclusive: P.END, queue: R.SPECS, scenarios: P.SCENARIOS,
    limits: {maximumNewCandidates: 6, maximumMarketEvaluations: 40, maximumExpectedUniqueCells: 32,
      maximumCellsPerSession: 12, maximumNewCandidatesPerUtcDay: 1, maximumSessionSeconds: 3600, maximumCellSeconds: 300, endsAt: END},
    costs: {spotFeePctPerSide: .1, slippageBpsPerSide: 2, euFeePctPerSide: .25, actualAccountFeesVerified: false},
    gate: {minimumTrades: 100, profitFactor: 1.2, maximumDrawdownPct: 15, maximumWinnerShare: .5,
      positiveDoubledCostAndDelay: true, absoluteAndPairedIncrementalLowerBoundPositive: true, alpha: .05 / 40,
      bootstrapReplicates: 10000, seed: 20261124},
    selection: 'Queue fixed before market scoring. Hypotheses and historical family selected after earlier inspected work; reused development only, unknown lifetime trial count. No lifetime error control.',
    exclusions: 'New fixed three-family six-specification queue; no changes to old versions, grid expansion or scoring-driven retuning. Broad technical families have prior research exposure; no novelty or global duplicate-free claim.',
    controlPolicy: 'First session reproduces both unchanged breakout and28d momentum controls in all four scenarios before candidate scoring. Reuse thereafter. Paired incremental bound uses momentum28d for every candidate.',
    guards: 'Source/input pins, isolated engine, hidden bounded workers, exclusive locks, daily session marker, immutable receipts. Failed/interrupted attempts require audit; no automatic reset.',
    independentValidation: false, reservedHoldoutConsumed: false, automaticForwardEvaluation: false, promotionAllowed: false,
    futureEvidence: 'Any passing development screen requires manual review and separately authorized genuinely future dates, never either reserved validation or an automatic collection extension.'};
  P.writeOnce(DIR, 'registration.json', registration);
  fs.writeFileSync(path.join(DIR, 'prepare.started.json'), JSON.stringify({registrationHash: P.objectHash(registration)}), {flag: 'wx'});
  fs.cpSync(path.join(OLD, 'engine'), ENGINE, {recursive: true, force: false, errorOnExist: true});
  const d = path.join(ENGINE, 'core/strategies');
  fs.copyFileSync(path.join(d, 'btc15m.js'), path.join(d, 'btcHistoryParent.js'), fs.constants.COPYFILE_EXCL);
  fs.copyFileSync(path.join(ROOT, 'scripts/btc_4h_history_queue_rules_v1.js'), path.join(d, 'btcHistoryRules.js'), fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(path.join(d, 'btc15m.js'), "module.exports=require('./btcHistoryRules').create(require('./btcHistoryParent'));\n");
  const input = JSON.parse(fs.readFileSync(INPUT)); P.checkInput(input, require(path.join(ENGINE, 'core/research/btcProtocol')));
  const engine = require('../tests/btc_plan1_v1').runAdmission(ENGINE); if (!units.passed || !engine.passed) throw Error('Pilot admission refused');
  const admission = {units, engine}; P.writeOnce(DIR, 'admission.json', admission);
  P.writeOnce(DIR, 'plan.json', {...registration, registrationHash: P.objectHash(registration), engineHash: engineHash(ENGINE), admissionHash: P.objectHash(admission)});
  console.log('Six historical specifications frozen; isolated engine admitted; no market scoring yet');
}
function ledger() {
  const file = path.join(DIR, 'trials.jsonl'), rows = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
  if (rows.length > 40 || new Set(rows.map(r => r.identity)).size !== rows.length) throw Error('Pilot ledger invalid');
  for (const row of rows) {
    if (!/^cell-[a-f0-9]{24}\.json$/.test(row.file)) throw Error('Invalid cell path');
    const result = P.verified(DIR, row.file);
    if (P.hash(fs.readFileSync(path.join(DIR, row.file))) !== row.resultHash || result.identity !== row.identity) throw Error('Cell receipt changed');
  }
  return rows;
}
function sessions() {
  const names = fs.readdirSync(DIR).filter(n => /^session-[1-6]\.json$/.test(n)).sort();
  for (const n of fs.readdirSync(DIR).filter(n => /^session-[1-6]\.started\.json$/.test(n))) {
    if (!fs.existsSync(path.join(DIR, n.replace('.started.json', '.json')))) throw Error('Interrupted session requires audit: ' + n);
  }
  return names.map(n => {
    const row = P.verified(DIR, n), md = fs.readFileSync(path.join(DIR, n.replace('.json', '.md')));
    if (P.hash(md) !== row.markdownHash) throw Error('Session Markdown changed'); return row;
  });
}
function worker() {
  const plan = verify(), job = JSON.parse(fs.readFileSync(0, 'utf8'));
  const active = fs.readdirSync(DIR).filter(n => /^session-[1-6]\.started\.json$/.test(n) && !fs.existsSync(path.join(DIR, n.replace('.started.json', '.json'))));
  if (active.length !== 1 || Object.keys(job).sort().join(',') !== 'scenario,spec' || Date.now() >= plan.limits.endsAt) throw Error('No unique active bounded session');
  const state = JSON.parse(fs.readFileSync(path.join(DIR, active[0]))), spec = plan.queue[state.index];
  if (!workerAllowed(job,spec) || Date.now() - state.startedAt >= plan.limits.maximumSessionSeconds * 1000) throw Error('Worker session scope refused');
  const scenario = plan.scenarios.find(s => s.id === job.scenario); if (!scenario) throw Error('Worker scenario refused');
  const input = JSON.parse(fs.readFileSync(INPUT)); P.checkInput(input, require(path.join(ENGINE, 'core/research/btcProtocol')));
  const candidate = require(path.join(ENGINE, 'core/strategies/btc15m')).candidates().find(c => c.id === job.spec);
  if (!candidate) throw Error('Candidate not registered');
  const out = require(path.join(ENGINE, 'core/backtest')).runBacktestOnCandles(runOptions(input, candidate, scenario));
  process.stdout.write(JSON.stringify({spec: job.spec, scenario: scenario.id, from: P.FROM, to: P.END, metrics: P.metrics(out, P.FROM, P.END), trades: out.tradeList}));
}
function finish(plan, completed, trials) {
  if (fs.existsSync(path.join(DIR, 'completion.json'))) { const done=P.verified(DIR, 'completion.json');
    if(done.planHash!==P.objectHash(plan)||done.resultHash!==P.hash(fs.readFileSync(path.join(DIR,'research-results.json')))||done.ledgerHash!==P.hash(fs.readFileSync(path.join(DIR,'trials.jsonl'))))throw Error('Completed queue receipts changed'); return; }
  const report = {at: new Date().toISOString(), planHash: P.objectHash(plan), symbol: 'BTCUSDT', timeframe: '4h', market: 'spot',
    paperOnly: true, developmentOnly: true, independentValidation: false, reservedHoldoutConsumed: false, promotionAllowed: false,
    completedSessions: completed.length, evaluations: trials.length, attemptBudgetUsed:trials.length+1, inheritedFailedAttempts:1, declaredCandidates: plan.queue.length,
    outcomes: completed.map(r => ({spec: r.spec, rows: r.rows, gate: r.gate, intervals: r.intervals, decision: r.decision})),
    manualDevelopmentReviewCandidates: completed.filter(r => r.gate.pass).map(r => r.spec),
    reason: completed.length === plan.queue.length ? 'frozen-queue-completed' : 'hard-end-reached', automaticNextCampaign: false};
  P.writeOnce(DIR, 'research-results.json', report);
  P.writeOnce(DIR, 'completion.json', {planHash: P.objectHash(plan), resultHash: P.hash(fs.readFileSync(path.join(DIR, 'research-results.json'))),
    ledgerHash: fs.existsSync(path.join(DIR, 'trials.jsonl')) ? P.hash(fs.readFileSync(path.join(DIR, 'trials.jsonl'))) : null});
}
function sessionDecision(completed, now) {
  if (completed.length > 6 || !Number.isFinite(now)) throw Error('Invalid session state');
  if (completed.length === 6 || now >= END) return 'finish';
  return completed.some(r => r.utcDay === new Date(now).toISOString().slice(0, 10)) ? 'reuse' : 'step';
}
function step() {
  const plan = verify(), prior = sessions(), trials = ledger();
  const disposition = sessionDecision(prior, Date.now());
  if (disposition === 'finish') { finish(plan, prior, trials); console.log('Pilot finished; no new evaluations authorized'); return; }
  const day = new Date().toISOString().slice(0, 10);
  if (disposition === 'reuse') { console.log('Today already completed; no additional candidate scored'); return; }
  const index = prior.length, spec = plan.queue[index], key = 'session-' + (index + 1), startedAt = Date.now();
  const orphan = fs.readdirSync(DIR).filter(n => /^cell-.*\.json\.attempt\.json$/.test(n) && !fs.existsSync(path.join(DIR, n.replace('.attempt.json', ''))));
  if (orphan.length) throw Error('Orphan market attempt requires audit');
  fs.writeFileSync(path.join(DIR, key + '.started.json'), JSON.stringify({index, startedAt, utcDay: day, spec: spec.id, planHash: P.objectHash(plan)}), {flag: 'wx'});
  const planHash = P.objectHash(plan), oldLedger = fs.readFileSync(path.join(OLD, 'trials.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  let newCells = 0, registeredCells = 0;
  function evaluate(id, scenario) {
    const identity = P.objectHash({planHash, spec: id, scenario}), name = 'cell-' + identity.slice(0, 24) + '.json';
    const old = trials.find(t => t.identity === identity);
    if (old) return P.verified(DIR, old.file);
    const attempts = fs.readdirSync(DIR).filter(n => /^cell-.*\.json\.attempt\.json$/.test(n)).length;
    if (++registeredCells > 12 || attempts + 1 >= 40 || Date.now() >= plan.limits.endsAt || Date.now() - startedAt >= 3600000) throw Error('Pilot compute/evaluation cap');
    const value = P.cell(DIR, name, identity, () => {
      const a=repairAudit(),cached=a.completedControls.find(r=>r.spec===id&&r.scenario===scenario.id);
      if(cached){const prior=P.verified(path.join(ROOT,a.originalDirectory),cached.file);console.log('Reusing auditedV1 control / '+scenario.id);return {spec:prior.spec,scenario:prior.scenario,from:prior.from,to:prior.to,metrics:prior.metrics,trades:prior.trades,reusedFromAudit:{file:cached.file,resultHash:cached.resultHash}};}
      newCells++;console.log(id + ' / ' + scenario.id);
      const remaining = Math.min(300000, 3600000 - (Date.now() - startedAt), plan.limits.endsAt - Date.now());
      const child = spawnSync(process.execPath, ['--max-old-space-size=1024', __filename, 'cell-worker'], {cwd: ROOT, windowsHide: true,
        timeout: Math.max(1, remaining), encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, input: JSON.stringify({spec: id, scenario: scenario.id}), env: {...process.env, ZGUA_LOCAL_ONLY: '1'}});
      if (child.error || child.status !== 0) throw Error('Failed/interrupted pilot cell; audit required: ' + (child.error?.message || child.stderr));
      return JSON.parse(child.stdout);
    });
    if (value.spec !== id || value.scenario !== scenario.id || value.from !== P.FROM || value.to !== P.END) throw Error('Cell scope mismatch');
    const row = {identity, file: name, spec: id, scenario: scenario.id, session: index + 1, resultHash: P.hash(fs.readFileSync(path.join(DIR, name)))};
    fs.appendFileSync(path.join(DIR, 'trials.jsonl'), JSON.stringify(row) + '\n'); trials.push(row); return value;
  }
  const controls = [], candidate = [];
  for (const controlId of [spec.control, R.BREAKOUT]) for (const scenario of plan.scenarios) {
    const c = evaluate(controlId, scenario), old = oldLedger.find(r => r.spec === controlId && r.scenario === scenario.id && r.role === 'full-development');
    if (!old) throw Error('Missing saved reference control'); const expected = P.verified(OLD, old.file);
    if (P.objectHash(c.metrics) !== P.objectHash(expected.metrics) || P.objectHash(c.trades) !== P.objectHash(expected.trades)) throw Error('Exact control parity failed'); controls.push(c);
  }
  for (const scenario of plan.scenarios) candidate.push(evaluate(spec.id, scenario));
  const base = candidate.find(r => r.scenario === 'base'), control = controls.find(r => r.scenario === 'base');
  const intervals = S.paired(base.metrics.pnl, control.metrics.pnl), gate = S.assess(candidate, intervals);
  gate.failures=gate.failures.map(f=>f==='no_incremental_pilot_evidence'?'no_incremental_history_evidence':f);
  const costRows = [...controls, ...candidate].map(r => ({spec: r.spec, scenario: r.scenario, count: r.metrics.trades,
    grossPct: r.metrics.grossPct, feesOnlyPct: r.metrics.feesOnlyPct, netPct: r.metrics.netPct, drawdownPct: r.metrics.drawdownPct,
    profitFactor: r.metrics.profitFactor, largestWinnerShare: r.metrics.largestWinnerShare}));
  const M = require('./btc_4h_trade_diagnostics_math_v1'), historical = JSON.parse(fs.readFileSync(INPUT));
  const p = require(path.join(ENGINE, 'core/strategies/btc15m')).candidates().find(c => c.id === spec.control).params;
  const frame = require(path.join(ENGINE, 'core/indicators')).buildIndicatorFrame(historical.signals, {...p,
    emaReclaim: p.emaFast || 20, emaTrendFast: p.emaSlow || 50, emaSlow: p.emaTrend || p.emaTrendLength, atrPeriod: 14, adxPeriod: 14});
  const indexByTime = new Map(frame.map((r, i) => [r.time, i]));
  const tagged = base.trades.map(t => { const i = indexByTime.get(t.entrySignalTime);
    if (!Number.isInteger(i)) throw Error('Missing causal regime signal');
    return {...t, entryRegime: M.regime(frame[i], frame[i - 168])}; });
  const breakdown = {exitYears: M.groups(tagged, t => new Date(t.exitTime * 1000).getUTCFullYear().toString()),
    duration: M.groups(tagged, t => (t.exitTime - t.entryTime) < 86400 ? 'under-1d' : (t.exitTime - t.entryTime) < 259200 ? '1d-to-3d' : '3d-plus'),
    regimes: M.groups(tagged, t => t.entryRegime),
    exits: M.groups(tagged, M.exitKind), concentration: M.concentration(tagged), turnover: M.economics(tagged)};
  const fmt=n=>n===null?'N/A':n.toFixed(3)+'%';
  const lines = ['# BTC 4h Historical Queue Session ' + (index + 1), '', spec.id, spec.definition, '',
    'Reused Jan2022-Oct2025 spot DEVELOPMENT only. Not independent validation or trading approval.', '',
    '| Rule | Scenario | N | Gross | Fees Only | Net | DD |', '|---|---|---:|---:|---:|---:|---:|'];
  for (const r of costRows) lines.push(`| ${r.spec} | ${r.scenario} | ${r.count} | ${fmt(r.grossPct)} | ${fmt(r.feesOnlyPct)} | ${fmt(r.netPct)} | ${fmt(r.drawdownPct)} |`);
  lines.push('', 'Base: assumed spot fees0.1%/side plus2bps/side slippage. Doubled costs double both; EU fees0.25%/side. Actual account fees unverified.',
    `Absolute lower bound ${intervals.absolute.lowerPct.toFixed(3)}%; paired incremental lower bound ${intervals.incremental.lowerPct.toFixed(3)}%; alpha=${intervals.alpha}.`,
    'Failures: ' + (gate.failures.join(', ') || 'none; manual development review only'), 'All old rejected decisions remain unchanged. No promotion, new observer, validation access or collection extension.');
  if(!tagged.length)for(const k of Object.keys(breakdown.turnover))if(/Currency|PctInitialCapital|Bps/.test(k))breakdown.turnover[k]=null;
  const md = lines.join('\n'); fs.writeFileSync(path.join(DIR, key + '.md'), md, {flag: 'wx'});
  const result = {at: new Date().toISOString(), utcDay: day, index, spec: spec.id, planHash, symbol: 'BTCUSDT', timeframe: '4h', market: 'spot',
    paperOnly: true, developmentOnly: true, independentValidation: false, reservedHoldoutConsumed: false, promoted: false,
    rows: costRows, gate, intervals, breakdown, newMarketEvaluations: newCells, totalMarketEvaluations: trials.length + 1, inheritedFailedAttempts:1,
    decision: gate.pass ? 'manual-development-review-only' : 'rejected-do-not-retune', markdownHash: P.hash(md)};
  verify(); P.writeOnce(DIR, key + '.json', result);
  if (index + 1 === plan.queue.length) finish(plan, [...prior, result], trials);
  console.log(JSON.stringify({completedSession: index + 1, candidate: spec.id, gate, rows: costRows, evaluations: trials.length, decision: result.decision}));
}
function main(command) {
  if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 3 || !['prepare', 'step', 'cell-worker'].includes(command)) throw Error('Local-only prepare or step, no extra arguments');
  disableNetwork(); if (command === 'cell-worker') return worker();
  fs.mkdirSync(DIR, {recursive: true}); return P.lock(DIR, () => command === 'prepare' ? prepare() : step());
}
module.exports = {sessionDecision,workerAllowed};
if (require.main === module) { try { main(process.argv[2]); } catch (e) {console.error(e.stack); process.exitCode = 1;} }
