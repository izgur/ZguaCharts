'use strict';
const fs = require('node:fs'), path = require('node:path'), {spawnSync} = require('node:child_process');
const P = require('./btc_plan1_policy_v1'), R = require('./btc_4h_episode_rules_v1');
const S = require('./btc_4h_episode_statistics_v1');
const {engineHash, disableNetwork} = require('./btc_plan1_v1');
const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'reports/research-campaigns/btc-4h-episode-v1');
const OLD = path.join(ROOT, 'reports/research-campaigns/btc-plan1-4h-v1');
const INPUT = path.join(ROOT, 'reports/research-campaigns/btc-fixed-history-v1/4h/input.json');
const ENGINE = path.join(DIR, 'engine');
const SOURCES = ['scripts/btc_4h_episode_study_v1.js', 'scripts/btc_4h_episode_statistics_v1.js',
  'tests/btc_4h_episode_admission_v1.js', 'scripts/btc_plan1_v1.js', 'tests/btc_plan1_v1.js'];
const sourceHashes = () => Object.fromEntries(SOURCES.map(f => [f, P.hash(fs.readFileSync(path.join(ROOT, f)))]));
function pinnedBytes(file, hash) {
  const bytes = fs.readFileSync(file);
  if (P.hash(bytes) !== hash) throw Error('Pinned source/input changed: ' + path.basename(file));
  return bytes;
}
function registration() {
  const r = P.verified(DIR, 'registration.json'), id = r.identity;
  if (r.identityHash !== P.objectHash(id) || id.symbol !== 'BTCUSDT' || id.timeframe !== '4h' ||
      id.from !== P.FROM || id.to !== P.END || id.maximumMarketCells !== 8 ||
      id.inputFile.replace(/\\/g, '/') !== path.relative(ROOT, INPUT).replace(/\\/g, '/') ||
      P.objectHash(id.specifications) !== P.objectHash([R.CONTROL, R.CANDIDATE]) ||
      P.objectHash(id.scenarios) !== P.objectHash(P.SCENARIOS)) throw Error('Registration scope changed');
  for (const [file, hash] of Object.entries(id.sources)) {
    pinnedBytes(path.join(ROOT, file), hash);
  }
  const plan = P.verified(OLD, 'plan.json'), completion = P.verified(OLD, 'completion.json'), results = P.verified(OLD, 'results.json');
  if (P.objectHash(plan) !== id.parentPlanHash || P.objectHash(completion) !== id.parentCompletionHash ||
      P.objectHash(results) !== id.parentResultsHash || completion.planHash !== id.parentPlanHash) throw Error('Parent identity changed');
  for (const [file, hash] of Object.entries(plan.sources)) {
    pinnedBytes(path.join(ROOT, file), hash);
  }
  for (const [file, hash] of Object.entries(completion.files)) {
    pinnedBytes(path.join(OLD, file), hash);
  }
  if (engineHash(path.join(OLD, 'engine')) !== plan.engineHash) throw Error('Parent engine changed');
  pinnedBytes(INPUT, id.inputHash);
  return r;
}
function copyEngine(target) {
  if (fs.existsSync(target)) throw Error('Refuse existing unregistered engine');
  fs.cpSync(path.join(OLD, 'engine'), target, {recursive: true, errorOnExist: true, force: false});
  const dir = path.join(target, 'core/strategies');
  fs.copyFileSync(path.join(dir, 'btc15m.js'), path.join(dir, 'btcEpisodeParent.js'), fs.constants.COPYFILE_EXCL);
  fs.copyFileSync(path.join(ROOT, 'scripts/btc_4h_episode_rules_v1.js'), path.join(dir, 'btcEpisodeRules.js'), fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(path.join(dir, 'btc15m.js'), "module.exports=require('./btcEpisodeRules').create(require('./btcEpisodeParent'));\n");
}
function prepare() {
  if (fs.existsSync(path.join(DIR, 'execution-plan.json'))) { verify(); console.log('Episode execution plan preserved'); return; }
  const r = registration();
  fs.writeFileSync(path.join(DIR, 'prepare.attempt.json'), JSON.stringify({at: new Date().toISOString(), registration: r.identityHash, sources: sourceHashes()}), {flag: 'wx'});
  copyEngine(ENGINE);
  const input = JSON.parse(fs.readFileSync(INPUT));
  P.checkInput(input, require(path.join(ENGINE, 'core/research/btcProtocol')));
  const admission = require('../tests/btc_4h_episode_admission_v1').runAdmission(ENGINE);
  if (!admission.passed) throw Error('Admission failed');
  P.writeOnce(DIR, 'admission.json', admission);
  const plan = {version: 'btc-4h-episode-execution-v1', at: new Date().toISOString(), registrationHash: r.identityHash,
    sources: sourceHashes(), engineHash: engineHash(ENGINE), inputHash: r.identity.inputHash,
    admissionHash: P.objectHash(admission), maxCells: 8, maxSecondsPerCell: 300, maxBatchHours: 2,
    noNetwork: true, paperOnly: true, developmentOnly: true, automaticNextStage: false};
  const snapshot = path.join(DIR, 'execution-source-snapshot'); fs.mkdirSync(snapshot);
  for (const file of SOURCES) fs.copyFileSync(path.join(ROOT, file), path.join(snapshot, file.replace(/[\\/]/g, '_')), fs.constants.COPYFILE_EXCL);
  P.writeOnce(DIR, 'execution-plan.json', plan);
  console.log('Episode engine admitted and execution sources pinned; market cells not yet run');
}
function verify() {
  const r = registration(), plan = P.verified(DIR, 'execution-plan.json'), admission = P.verified(DIR, 'admission.json');
  if (plan.registrationHash !== r.identityHash || P.objectHash(plan.sources) !== P.objectHash(sourceHashes()) ||
      plan.engineHash !== engineHash(ENGINE) || plan.inputHash !== r.identity.inputHash ||
      !admission.passed || plan.admissionHash !== P.objectHash(admission)) throw Error('Execution identity changed');
  return plan;
}
function runOptions(input, candidate, scenario) {
  return {source: 'bybit_spot', symbol: 'BTCUSDT', strategy: candidate.strategy,
    interval: '4h', executionInterval: '5m', candles: input.signals, executionCandles: input.execution,
    regimeCandles: [], tradeStartTime: P.FROM,
    params: {...candidate.params, strictResearch: true, shortMode: false, reversionDirection: 'long', accountEquity: 10000,
      riskPct: .0025, maxPositionPct: 100, maxNotional: 10000, fillModel: 'next-open',
      feePct: scenario.feePct, slippagePct: scenario.slipPct, entryDelayBars: scenario.delay}};
}
function worker() {
  verify();
  const job = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (Object.keys(job).sort().join(',') !== 'scenario,spec' || ![R.CONTROL, R.CANDIDATE].includes(job.spec)) throw Error('Worker scope refused');
  const scenario = P.SCENARIOS.find(s => s.id === job.scenario);
  if (!scenario) throw Error('Worker scenario refused');
  const rules = require(path.join(ENGINE, 'core/strategies/btc15m'));
  const candidate = rules.candidates().find(c => c.id === job.spec);
  if (!candidate) throw Error('Missing registered candidate');
  const input = JSON.parse(fs.readFileSync(INPUT)); P.checkInput(input, require(path.join(ENGINE, 'core/research/btcProtocol')));
  const result = require(path.join(ENGINE, 'core/backtest')).runBacktestOnCandles(runOptions(input, candidate, scenario));
  const metrics = P.metrics(result, P.FROM, P.END);
  if (job.spec === R.CANDIDATE) assertEpisodes(result.tradeList, input.signals);
  process.stdout.write(JSON.stringify({spec: job.spec, scenario: scenario.id, from: P.FROM, to: P.END,
    metrics, trades: result.tradeList}));
}
function assertEpisodes(trades, signals) {
  const indices = new Map(signals.map((b, i) => [b.time, i])), used = new Set();
  for (const t of trades) {
    const i = indices.get(t.entrySignalTime);
    if (i === undefined || i < 600 || t.entrySignalTime < P.FROM || t.entryFillTime <= t.entrySignalTime) throw Error('Episode entry timing mismatch');
    const episode = R.episodeStart(signals, i);
    if (episode === null || used.has(episode)) throw Error('Duplicate or nonpositive episode entry');
    used.add(episode);
  }
}
function oldControl(scenario) {
  const ledger = fs.readFileSync(path.join(OLD, 'trials.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  const rows = ledger.filter(r => r.spec === R.CONTROL && r.scenario === scenario && r.role === 'full-development');
  if (rows.length !== 1 || !/^cell-[a-f0-9]{24}\.json$/.test(rows[0].file)) throw Error('Ambiguous parent control');
  const row = rows[0], cell = P.verified(OLD, row.file);
  if (P.hash(fs.readFileSync(path.join(OLD, row.file))) !== row.resultHash || cell.identity !== row.identity ||
      cell.spec.id !== R.CONTROL || cell.scenario !== scenario || cell.from !== P.FROM || cell.to !== P.END) throw Error('Parent control changed');
  return cell;
}
function writeStatus(value) {
  const file = path.join(DIR, 'status.json'), tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({at: new Date().toISOString(), ...value}, null, 2), {flag: 'wx'}); fs.renameSync(tmp, file);
}
function run() {
  const plan = verify(), planHash = P.objectHash(plan), completedFile = path.join(DIR, 'completion.json');
  if (fs.existsSync(completedFile)) {
    const c = P.verified(DIR, 'completion.json');
    if (c.planHash !== planHash) throw Error('Completion changed');
    for (const [file, hash] of Object.entries(c.files)) if (P.hash(fs.readFileSync(path.join(DIR, file))) !== hash) throw Error('Completed artifact changed');
    console.log('Episode completed results preserved; no rescoring'); return;
  }
  const ledgerFile = path.join(DIR, 'trials.jsonl'), start = Date.now();
  const ledger = fs.existsSync(ledgerFile) ? fs.readFileSync(ledgerFile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
  if (ledger.length > 8 || new Set(ledger.map(r => r.identity)).size !== ledger.length) throw Error('Invalid trial ledger');
  const all = [];
  // Every unchanged control must reproduce before admitting any candidate market cell.
  for (const spec of [R.CONTROL, R.CANDIDATE]) for (const scenario of P.SCENARIOS) {
    if (Date.now() - start > plan.maxBatchHours * 3600000) throw Error('Batch budget exceeded; saved cells preserved');
    const identity = P.objectHash({planHash, spec, scenario}), name = 'cell-' + identity.slice(0, 24) + '.json';
    const cell = P.cell(DIR, name, identity, () => {
      writeStatus({phase: 'running', spec, scenario: scenario.id, completedCells: ledger.length});
      console.log(spec + ' / ' + scenario.id);
      const child = spawnSync(process.execPath, ['--max-old-space-size=1024', __filename, 'cell-worker'], {
        cwd: ROOT, windowsHide: true, timeout: plan.maxSecondsPerCell * 1000, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
        input: JSON.stringify({spec, scenario: scenario.id}), env: {...process.env, ZGUA_LOCAL_ONLY: '1'}});
      if (child.error || child.status !== 0) throw Error('Cell failed; audit required: ' + (child.error?.message || child.stderr));
      return JSON.parse(child.stdout);
    });
    if (cell.spec !== spec || cell.scenario !== scenario.id || cell.from !== P.FROM || cell.to !== P.END) throw Error('Saved cell scope mismatch');
    const old = ledger.find(r => r.identity === identity), digest = P.hash(fs.readFileSync(path.join(DIR, name)));
    if (old && (old.file !== name || old.resultHash !== digest)) throw Error('Trial ledger changed');
    if (!old) {
      const row = {at: new Date().toISOString(), identity, file: name, resultHash: digest, spec, scenario: scenario.id};
      fs.appendFileSync(ledgerFile, JSON.stringify(row) + '\n'); ledger.push(row);
    }
    if (spec === R.CONTROL) {
      const expected = oldControl(scenario.id);
      if (P.objectHash(cell.metrics) !== P.objectHash(expected.metrics) || P.objectHash(cell.trades) !== P.objectHash(expected.trades)) throw Error('Control parity failed: ' + scenario.id);
    }
    all.push(cell);
  }
  const expectedIdentities = all.map(c => c.identity).sort();
  if (ledger.length !== 8 || P.objectHash(ledger.map(r => r.identity).sort()) !== P.objectHash(expectedIdentities)) throw Error('Unexpected trial set');
  verify();
  const candidate = all.filter(c => c.spec === R.CANDIDATE), control = all.filter(c => c.spec === R.CONTROL);
  const cb = candidate.find(c => c.scenario === 'base'), bb = control.find(c => c.scenario === 'base');
  const intervals = S.pairedIntervals(cb.metrics.pnl, bb.metrics.pnl), gate = S.assess(candidate, intervals);
  const prior = P.verified(OLD, 'results.json');
  const results = {at: new Date().toISOString(), planHash, symbol: 'BTCUSDT', timeframe: '4h', market: 'spot',
    paperOnly: true, developmentOnly: true, independentValidation: false, reservedHoldoutsRead: false,
    actualAccountFeesVerified: false, promotionAllowed: false, cellCount: 8, controlParity: 'exact metrics and trades, all four scenarios',
    rows: all.map(({trades, ...r}) => r), intervals, gate,
    decision: gate.pass ? 'manual-development-review-only' : 'rejected-stop-this-version', automaticNextStage: false,
    priorMatrix: prior.fullScreens.map(s => ({id: s.spec.id, gate: s.gate,
      rows: s.rows.map(r => ({scenario: r.scenario, trades: r.metrics.trades, grossPct: r.metrics.grossPct,
        feesOnlyPct: r.metrics.feesOnlyPct, netPct: r.metrics.netPct, drawdownPct: r.metrics.drawdownPct}))})),
    notes: ['Gross and fees-only attribute the same costed sizing path; account fees unverified.',
      'All history previously inspected. Adaptive 28-day selection, prior compression claim and unknown lifetime trials prevent a lifetime error-control claim.',
      'Exit-week resampling uses paired draws but multi-week trades can retain dependence.',
      'No new observer, rolling stage, risk increase, exit tuning or holdout evaluation is launched.']};
  P.writeOnce(DIR, 'results.json', results);
  P.writeOnce(DIR, 'trial-registry.json', {planHash, allTrials: ledger, parentPlanHash: prior.planHash,
    priorPlan1Cells: 24, knownEarlierCampaignBacktests: 31750, lifetimeTrialCountKnown: false,
    note: 'Control reproductions are not new independent evidence. No search-history reset.'});
  const fmt = v => v === null ? 'unavailable' : v.toFixed(3) + '%';
  const lines = ['# BTCUSDT 4h Single-Episode Development Results', '',
    'Previously inspected spot history only. Not independent validation or trading approval.', '',
    '| Rule | Scenario | Trades | Gross | Fees Only | Net | DD |', '|---|---|---:|---:|---:|---:|---:|'];
  for (const c of all) lines.push(`| ${c.spec} | ${c.scenario} | ${c.metrics.trades} | ${fmt(c.metrics.grossPct)} | ${fmt(c.metrics.feesOnlyPct)} | ${fmt(c.metrics.netPct)} | ${fmt(c.metrics.drawdownPct)} |`);
  lines.push('', 'Base assumption: Bybit global spot taker 0.1%/side, modeled slippage 2 bps/side. Actual account fees unverified.',
    'Double-cost doubles both; delay adds one 4h entry bar; EU uses 0.25% fee/side and 2 bps slippage/side.',
    '', `Candidate absolute lower bound: ${fmt(intervals.absolute.lowerPct)}; paired incremental lower bound: ${fmt(intervals.incremental.lowerPct)}.`,
    `Decision: ${results.decision}. Failures: ${gate.failures.join(', ') || 'none'}.`, '',
    'The complete prior six-rule scenario matrix and failures are preserved in results.json. No automatic follow-up stage.');
  fs.writeFileSync(path.join(DIR, 'results.md'), lines.join('\n'), {flag: 'wx'});
  P.writeOnce(DIR, 'completion.json', {at: new Date().toISOString(), planHash,
    files: Object.fromEntries(['results.json', 'results.json.receipt.json', 'results.md', 'trial-registry.json',
      'trial-registry.json.receipt.json', 'trials.jsonl'].map(file => [file, P.hash(fs.readFileSync(path.join(DIR, file)))]))});
  writeStatus({phase: 'completed', completedCells: 8, decision: results.decision, gate});
  console.log(JSON.stringify({completedCells: 8, decision: results.decision, gate}));
}
function main(command) {
  if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 3 || !['prepare', 'run', 'cell-worker'].includes(command)) throw Error('Use local-only prepare or run, no extra arguments');
  disableNetwork();
  if (command === 'cell-worker') return worker();
  return P.lock(DIR, () => command === 'prepare' ? prepare() : run());
}
module.exports = {copyEngine, assertEpisodes, runOptions, registration, pinnedBytes};
if (require.main === module) { try { main(process.argv[2]); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
