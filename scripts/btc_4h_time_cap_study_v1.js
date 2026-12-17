'use strict';
const fs = require('node:fs'), path = require('node:path'), {spawnSync} = require('node:child_process');
const P = require('./btc_plan1_policy_v1'), R = require('./btc_4h_time_cap_rules_v1');
const S = require('./btc_4h_episode_statistics_v1'), {runOptions} = require('./btc_4h_episode_study_v1');
const {engineHash, disableNetwork} = require('./btc_plan1_v1');
const ROOT = path.resolve(__dirname, '..'), BASE = path.join(ROOT, 'reports/research-campaigns');
const OLD = path.join(BASE, 'btc-plan1-4h-v1'), DIR = path.join(BASE, 'btc-4h-time-cap-v1'), ENGINE = path.join(DIR, 'engine');
const INPUT = path.join(BASE, 'btc-fixed-history-v1/4h/input.json');
const SOURCES = ['scripts/btc_4h_time_cap_study_v1.js', 'scripts/btc_4h_time_cap_rules_v1.js',
  'tests/btc_4h_time_cap_v1.js', 'docs/btc-4h-time-cap-v1.md', 'scripts/btc_4h_episode_statistics_v1.js',
  'scripts/btc_4h_episode_study_v1.js', 'scripts/btc_plan1_policy_v1.js', 'scripts/btc_plan1_v1.js', 'tests/btc_plan1_v1.js', 'scripts/audit_btc_4h_data_map_v1.js', 'tests/btc_4h_data_map_v1.js'];
const sourceHashes = () => Object.fromEntries(SOURCES.map(n => [n, P.hash(fs.readFileSync(path.join(ROOT, n)))]));
function parent() {
  const p = P.verified(OLD, 'plan.json'), done = P.verified(OLD, 'completion.json');
  if (p.symbol !== 'BTCUSDT' || p.timeframe !== '4h' || p.from !== P.FROM || p.toExclusive !== P.END || done.planHash !== P.objectHash(p)) throw Error('Parent scope changed');
  for (const [n, h] of Object.entries(p.sources)) if (P.hash(fs.readFileSync(path.join(ROOT, n))) !== h) throw Error('Parent source changed');
  for (const [n, h] of Object.entries(done.files)) if (P.hash(fs.readFileSync(path.join(OLD, n))) !== h) throw Error('Parent result changed');
  if (engineHash(path.join(OLD, 'engine')) !== p.engineHash || P.hash(fs.readFileSync(INPUT)) !== p.inputHash) throw Error('Parent engine/input changed');
  return p;
}
function verify() {
  const p = P.verified(DIR, 'plan.json'), old = parent();
  if (P.objectHash(p.sources) !== P.objectHash(sourceHashes()) || p.parentPlanHash !== P.objectHash(old) ||
      p.engineHash !== engineHash(ENGINE) || p.inputHash !== old.inputHash ||
      P.objectHash(p.specs) !== P.objectHash([R.CONTROL, R.CANDIDATE]) || P.objectHash(p.scenarios) !== P.objectHash(P.SCENARIOS)) throw Error('Registered execution identity changed');
  const mapReport = P.verified(path.join(BASE, 'btc-4h-data-map-v1-20261128'), 'results.json');
  if (p.dataMapHash !== P.objectHash(mapReport)) throw Error('Pinned data map changed');
  return p;
}
function prepare() {
  if (fs.existsSync(path.join(DIR, 'plan.json'))) { verify(); console.log('Time-cap registered plan preserved'); return; }
  if (fs.existsSync(path.join(DIR, 'prepare.started.json'))) throw Error('Interrupted preparation requires audit');
  const mapDir = path.join(BASE, 'btc-4h-data-map-v1-20261128'), mapReport = P.verified(mapDir, 'results.json'), mapDone = P.verified(mapDir, 'completion.json');
  if (mapReport.approvedScoringInterval.from !== P.FROM || mapReport.approvedScoringInterval.toExclusive !== P.END || mapReport.validationRead !== false) throw Error('Unsafe data map');
  for (const [n, h] of Object.entries(mapDone.files)) if (P.hash(fs.readFileSync(path.join(mapDir, n))) !== h) throw Error('Data map receipt changed');
  const old = parent(), auditDir = path.join(BASE, 'btc-4h-trade-failure-audit-v1'), audit = P.verified(auditDir, 'results.json');
  if (audit.rows.some(r => !r.accountingAndAlignment.passed)) throw Error('Resolve trade accounting before a new comparison');
  const units = require('../tests/btc_4h_time_cap_v1').units();
  const registration = {at: new Date().toISOString(), sources: sourceHashes(), parentPlanHash: P.objectHash(old), diagnosticHash: P.objectHash(audit), dataMapHash: P.objectHash(mapReport),
    symbol: 'BTCUSDT', timeframe: '4h', market: 'spot', paperOnly: true, developmentOnly: true, from: P.FROM, toExclusive: P.END,
    specs: [R.CONTROL, R.CANDIDATE], scenarios: P.SCENARIOS,
    rationale: 'One exploratory mechanism: remove mandatory48-bar breakout liquidation to test signal-driven duration with unchanged protective exits. Positive saved time-exit buckets are not causal evidence for removing or keeping that rule.',
    change: 'Candidate alone removes the48-bar time exit via delegated maxHoldBars=Number.MAX_SAFE_INTEGER. Entries, Donchian20 exit, minimum hold, protective stops/targets/trailing, cooldown and sizing stay unchanged.',
    maximumCells: 8, gates: {minimumTrades: 100, minimumProfitFactor: 1.2, maximumDrawdownPct: 15, maximumWinnerShare: .5,
      absoluteAndPairedIncrementalLowerBoundPositive: true, alpha: .05 / 8, positiveDoubleCostAndDelayedNet: true},
    selectionHistory: 'Adaptive post-selection on reused history; previous Plan1 and single-episode rejections remain unchanged. No lifetime multiple-testing correction.',
    independentValidation: false, reservedHoldoutConsumed: false, automaticNextStage: false,
    futureEvidence: 'A new independent period would need separately authorized dates/data, cannot reuse either reserved prospective validation and cannot extend collection beyond Dec30 23UTC.',
    maxSecondsPerCell: 300, maxBatchHours: 2};
  P.writeOnce(DIR, 'registration.json', registration);
  fs.writeFileSync(path.join(DIR, 'prepare.started.json'), JSON.stringify({registrationHash: P.objectHash(registration)}), {flag: 'wx'});
  fs.cpSync(path.join(OLD, 'engine'), ENGINE, {recursive: true, force: false, errorOnExist: true});
  const strategyDir = path.join(ENGINE, 'core/strategies');
  fs.copyFileSync(path.join(strategyDir, 'btc15m.js'), path.join(strategyDir, 'btcTimeCapParent.js'), fs.constants.COPYFILE_EXCL);
  fs.copyFileSync(path.join(ROOT, 'scripts/btc_4h_time_cap_rules_v1.js'), path.join(strategyDir, 'btcTimeCapRules.js'), fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(path.join(strategyDir, 'btc15m.js'), "module.exports=require('./btcTimeCapRules').create(require('./btcTimeCapParent'));\n");
  const input = JSON.parse(fs.readFileSync(INPUT)); P.checkInput(input, require(path.join(ENGINE, 'core/research/btcProtocol')));
  const admission = require('../tests/btc_plan1_v1').runAdmission(ENGINE); if (!units.passed || !admission.passed) throw Error('Admission refused');
  P.writeOnce(DIR, 'admission.json', {units, engine: admission});
  P.writeOnce(DIR, 'plan.json', {...registration, registrationHash: P.objectHash(registration), engineHash: engineHash(ENGINE), inputHash: old.inputHash});
  console.log('One candidate and unchanged control registered; isolated engine admitted; no market cells scored yet');
}
function worker() {
  verify(); const job = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (Object.keys(job).sort().join(',') !== 'scenario,spec' || ![R.CONTROL, R.CANDIDATE].includes(job.spec)) throw Error('Worker spec refused');
  const scenario = P.SCENARIOS.find(s => s.id === job.scenario); if (!scenario) throw Error('Worker cost scenario refused');
  const input = JSON.parse(fs.readFileSync(INPUT)); P.checkInput(input, require(path.join(ENGINE, 'core/research/btcProtocol')));
  const candidate = require(path.join(ENGINE, 'core/strategies/btc15m')).candidates().find(c => c.id === job.spec);
  const output = require(path.join(ENGINE, 'core/backtest')).runBacktestOnCandles(runOptions(input, candidate, scenario));
  process.stdout.write(JSON.stringify({spec: job.spec, scenario: scenario.id, from: P.FROM, to: P.END,
    metrics: P.metrics(output, P.FROM, P.END), trades: output.tradeList}));
}
function run() {
  const plan = verify(), planHash = P.objectHash(plan);
  if (fs.existsSync(path.join(DIR, 'completion.json'))) {
    const done = P.verified(DIR, 'completion.json'); if (done.planHash !== planHash) throw Error('Completion identity changed');
    for (const [n, h] of Object.entries(done.files)) if (P.hash(fs.readFileSync(path.join(DIR, n))) !== h) throw Error('Completed result changed');
    console.log('Completed time-cap results preserved; no rescoring'); return;
  }
  const ledgerFile = path.join(DIR, 'trials.jsonl'), ledger = fs.existsSync(ledgerFile) ? fs.readFileSync(ledgerFile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
  if (ledger.length > 8 || new Set(ledger.map(r => r.identity)).size !== ledger.length) throw Error('Trial ledger invalid');
  const oldLedger = fs.readFileSync(path.join(OLD, 'trials.jsonl'), 'utf8').trim().split('\n').map(JSON.parse), rows = [], start = Date.now();
  for (const spec of plan.specs) for (const scenario of plan.scenarios) {
    if (Date.now() - start > plan.maxBatchHours * 3600000) throw Error('Batch budget reached; preserve saved cells');
    const identity = P.objectHash({planHash, spec, scenario}), name = 'cell-' + identity.slice(0, 24) + '.json';
    const cell = P.cell(DIR, name, identity, () => {
      console.log(spec + ' / ' + scenario.id);
      const child = spawnSync(process.execPath, ['--max-old-space-size=1024', __filename, 'cell-worker'], {cwd: ROOT, windowsHide: true,
        timeout: plan.maxSecondsPerCell * 1000, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
        input: JSON.stringify({spec, scenario: scenario.id}), env: {...process.env, ZGUA_LOCAL_ONLY: '1'}});
      if (child.error || child.status !== 0) throw Error('Cell failed; audit required: ' + (child.error?.message || child.stderr));
      return JSON.parse(child.stdout);
    });
    if (cell.spec !== spec || cell.scenario !== scenario.id || cell.from !== P.FROM || cell.to !== P.END) throw Error('Saved cell scope changed');
    const digest = P.hash(fs.readFileSync(path.join(DIR, name))), prior = ledger.find(r => r.identity === identity);
    if (prior && (prior.file !== name || prior.resultHash !== digest)) throw Error('Ledger receipt changed');
    if (!prior) { const row = {identity, file: name, resultHash: digest, spec, scenario: scenario.id}; fs.appendFileSync(ledgerFile, JSON.stringify(row) + '\n'); ledger.push(row); }
    if (spec === R.CONTROL) {
      const old = oldLedger.find(r => r.spec === spec && r.scenario === scenario.id && r.role === 'full-development');
      if (!old) throw Error('Missing parent control');
      const expected = P.verified(OLD, old.file);
      if (P.objectHash(expected.metrics) !== P.objectHash(cell.metrics) || P.objectHash(expected.trades) !== P.objectHash(cell.trades)) throw Error('Exact control parity failed');
    }
    rows.push(cell);
  }
  if (ledger.length !== 8 || P.objectHash(ledger.map(r => r.identity).sort()) !== P.objectHash(rows.map(r => r.identity).sort())) throw Error('Unexpected trial set');
  verify(); const candidate = rows.filter(r => r.spec === R.CANDIDATE), base = candidate.find(r => r.scenario === 'base');
  const control = rows.find(r => r.spec === R.CONTROL && r.scenario === 'base');
  const intervals = S.pairedIntervals(base.metrics.pnl, control.metrics.pnl), gate = S.assess(candidate, intervals);
  gate.failures = gate.failures.map(f => f === 'no_incremental_compression_evidence' ? 'no_incremental_time_cap_evidence' : f);
  const report = {at: new Date().toISOString(), planHash, symbol: 'BTCUSDT', timeframe: '4h', market: 'spot', paperOnly: true,
    developmentOnly: true, independentValidation: false, reservedHoldoutConsumed: false, promoted: false,
    controlParity: 'exact full trade lists and metrics for all four scenarios', rows: rows.map(({trades, ...r}) => r), intervals, gate,
    decision: gate.pass ? 'manual-development-review-only' : 'rejected-stop-this-version', automaticNextStage: false,
    costs: {spotFeePctPerSide: .1, slippageBpsPerSide: 2, euFeePctPerSide: .25, accountFeesVerified: false},
    caveats: ['All history previously inspected; not independent validation. No new observer or collection extension.',
      'One changed close-signal rule; protective intrabar exits remain. Difference is whole-path, not isolated causality.',
      'Earlier research selection and unknown lifetime trials remain; eight-cell alpha is not lifetime error control.',
      'Terminal liquidation retains the documented timestamp convention. Actual execution remains unverified.']};
  P.writeOnce(DIR, 'results.json', report);
  const fmt = n => n === null ? 'unavailable' : n.toFixed(3) + '%';
  const lines = ['# BTC 4h Breakout Time-Cap Comparison', '', 'Reused Jan2022-Oct2025 spot development. Not independent validation or trading approval.', '',
    '| Rule | Scenario | N | Gross | Fees Only | Net | DD |', '|---|---|---:|---:|---:|---:|---:|'];
  for (const r of rows) lines.push(`| ${r.spec} | ${r.scenario} | ${r.metrics.trades} | ${fmt(r.metrics.grossPct)} | ${fmt(r.metrics.feesOnlyPct)} | ${fmt(r.metrics.netPct)} | ${fmt(r.metrics.drawdownPct)} |`);
  lines.push('', 'Assumed Bybit spot fees 0.1%/side plus 2bps/side modeled slippage. Actual fees unverified. Double-cost doubles both; EU fees 0.25%/side; delay adds one 4h entry bar.',
    '', `Absolute lower bound ${fmt(intervals.absolute.lowerPct)}; paired incremental lower bound ${fmt(intervals.incremental.lowerPct)}.`,
    `Decision: ${report.decision}; failures: ${gate.failures.join(', ') || 'none'}.`, '', ...report.caveats);
  fs.writeFileSync(path.join(DIR, 'results.md'), lines.join('\n'), {flag: 'wx'});
  P.writeOnce(DIR, 'completion.json', {planHash, files: Object.fromEntries(['results.json', 'results.json.receipt.json', 'results.md', 'trials.jsonl'].map(n => [n, P.hash(fs.readFileSync(path.join(DIR, n)))]))});
  console.log(JSON.stringify({completedCells: 8, decision: report.decision, gate, candidateBase: base.metrics, intervals}));
}
function main(command) {
  if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 3 || !['prepare', 'run', 'cell-worker'].includes(command)) throw Error('Requires local-only prepare or run, no extra arguments');
  disableNetwork(); if (command === 'cell-worker') return worker();
  fs.mkdirSync(DIR, {recursive: true}); return P.lock(DIR, () => command === 'prepare' ? prepare() : run());
}
if (require.main === module) { try { main(process.argv[2]); } catch (e) {console.error(e.stack); process.exitCode = 1;} }
