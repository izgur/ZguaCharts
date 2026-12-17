'use strict';
const fs = require('node:fs'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const P = require('./btc_plan1_policy_v1'), R = require('./btc_plan1_rules_v1');
const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'reports/research-campaigns/btc-plan1-4h-v1');
const INPUT = path.join(ROOT, 'reports/research-campaigns/btc-fixed-history-v1/4h/input.json');
const SOURCES = ['scripts/btc_plan1_v1.js', 'scripts/btc_plan1_rules_v1.js', 'scripts/btc_plan1_policy_v1.js', 'tests/btc_plan1_v1.js'];
function sourceHashes() { return Object.fromEntries(SOURCES.map(f => [f, P.hash(fs.readFileSync(path.join(ROOT, f)))])); }
function engineHash(dir) {
  const files = [];
  function visit(relative) {
    for (const name of fs.readdirSync(path.join(dir, relative)).sort()) {
      const rel = path.join(relative, name), file = path.join(dir, rel);
      if (fs.lstatSync(file).isSymbolicLink()) throw Error('Plan1 symlink engine refused');
      if (fs.statSync(file).isDirectory()) visit(rel);
      else files.push([rel.replace(/\\/g, '/'), P.hash(fs.readFileSync(file))]);
    }
  }
  visit(''); return P.objectHash(files);
}
function status(value) {
  const file = path.join(DIR, 'status.json'), tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({at: new Date().toISOString(), symbol: 'BTCUSDT', timeframe: '4h', paperOnly: true, ...value}, null, 2), {flag: 'wx'});
  fs.renameSync(tmp, file);
}
function prepare() {
  if (fs.existsSync(path.join(DIR, 'plan.json'))) { verify(); console.log('Plan1 registered plan preserved'); return; }
  if (fs.existsSync(path.join(DIR, 'prepare.attempt.json'))) throw Error('Interrupted Plan1 preparation; audit required');
  fs.writeFileSync(path.join(DIR, 'prepare.attempt.json'), JSON.stringify({at: new Date().toISOString(), sources: sourceHashes()}), {flag: 'wx'});
  const parent = require('./btc_fixed_study').load('4h');
  P.checkInput(parent.input, parent.p);
  const engine = path.join(DIR, 'engine');
  if (fs.existsSync(engine)) throw Error('Unregistered engine already exists');
  fs.cpSync(parent.engine, engine, {recursive: true, errorOnExist: true, force: false});
  const strategies = path.join(engine, 'core/strategies');
  fs.copyFileSync(path.join(strategies, 'btc15m.js'), path.join(strategies, 'btcPlan1Parent.js'), fs.constants.COPYFILE_EXCL);
  fs.copyFileSync(path.join(ROOT, 'scripts/btc_plan1_rules_v1.js'), path.join(strategies, 'btcPlan1Rules.js'), fs.constants.COPYFILE_EXCL);
  // Generate the isolated adapter; no original or active research source is edited.
  fs.writeFileSync(path.join(strategies, 'btc15m.js'), "module.exports=require('./btcPlan1Rules').create(require('./btcPlan1Parent'));\n");
  const admission = require('../tests/btc_plan1_v1').runAdmission(engine);
  P.writeOnce(DIR, 'admission.json', admission);
  fs.mkdirSync(path.join(DIR, 'source-snapshot'));
  for (const file of SOURCES) fs.copyFileSync(path.join(ROOT, file), path.join(DIR, 'source-snapshot', file.replace(/[\\/]/g, '_')), fs.constants.COPYFILE_EXCL);
  const plan = {version: 'btc-plan1-4h-v1', registeredAt: new Date().toISOString(), symbol: 'BTCUSDT', market: 'spot', timeframe: '4h',
    paperOnly: true, localOnly: true, developmentOnly: true, independentValidation: false,
    from: P.FROM, toExclusive: P.END, warmupFrom: P.FROM - P.WARMUP,
    exclusion: {from: P.END, to: 'all later data', reason: 'Conservative firewall covering documented historical/final and both prospective reserved windows'},
    inputFile: path.relative(ROOT, INPUT), inputHash: P.hash(fs.readFileSync(INPUT)), inputObjectHash: parent.p.hash(parent.input),
    venueAgreement: {priorVenueHash: parent.input.provenance.venueHash, nativeBarsReDownloaded: false, aggregateRechecked: true},
    exposureMap: {status: 'All scored 2022-2025 history was previously inspected; chronological folds remain development',
      references: ['btc-fixed-history-v1', 'btc-opportunity-panels-v1', 'legacy-and-breakout-audit-20261118-v1']},
    parentCodeHash: parent.job.codeHash, parentRunner: P.hash(fs.readFileSync(path.join(ROOT, 'scripts/btc_fixed_study.js'))),
    engineHash: engineHash(engine), sources: sourceHashes(), specs: R.SPECS, scenarios: P.SCENARIOS,
    rules: {warmupBars: 600, breakout: 'close above previous 20-bar high',
      compression: 'previous-bar ATR14/close <= median of 126 preceding ATR14/close values, excluding previous and current bars',
      momentum: 'positive close-to-close return over fixed 42/168/504 completed 4h bars; positive-state entries may recur after exits',
      commonExits: 'Fixed Donchian20/time stop and existing protective ATR exits; trend control retains its EMA50 exit',
      maxHoldBars: 48, atrStop: 2.2, targetAtr: 5.5, minHoldBars: 2,
      note: 'Momentum-gated common-risk tactics, not pure continuously invested momentum allocations or replications of a published strategy'},
    risk: {initialEquity: 10000, initialStopRiskFraction: .0025, maximumCashExposurePct: 100, maximumNotional: 10000, longOnly: true},
    gates: {minimumTrades: 100, minimumProfitFactor: 1.2, maximumDrawdownPct: 15, maximumWinnerShare: .5,
      adjustedAlpha: .05 / 6, positiveWeekBlockLowerBound: true, positiveDoubledCostAndDelayedNet: true,
      compressionRequiresPairedIncrementalLowerBound: true, accountFeesVerified: false},
    stages: {initial: 'six fixed specifications x four full-development scenarios',
      rolling: 'Only if initial candidates pass: all six rules, 365d train / 90d test folds; initial survivors also receive stress folds',
      survivorGate: '>=100 rolling test trades, PF>=1.2, DD<=15%, positive median fold and adjusted absolute AND risk-matched incremental lower bounds; stress net positive',
      future: 'No reserved data access or automatic observer. Any passing candidate requires separate future protocol/authorization'},
    benchmark: 'Cash and costed 100% buy-and-hold; conditional rolling benchmark exposure estimated from training daily volatility only, capped at 100%',
    batchLimits: {maximumSpecs: 6, maximumRunHours: 6, maximumWallSecondsPerCell: 300, noNetwork: true, noAutomaticExpansion: true},
    selection: 'Training-only eligibility: >=20 trades, positive net, PF>=1.1, DD<=15; rank positive median family net-minus-DD-penalty, then ID. Otherwise cash.',
    multipleTesting: 'Six-cell adjustment is not a correction for unknown lifetime trials; all results are reused exploratory development',
    collectionDeadlineUnchanged: '2026-12-30T23:00:00Z'};
  P.writeOnce(DIR, 'plan.json', plan); status({phase: 'registered', cellsCompleted: 0});
  console.log('Plan1 prepared: six BTCUSDT 4h specifications, isolated admitted engine, protected dates');
}
function verify() {
  const plan = P.verified(DIR, 'plan.json');
  if (plan.timeframe !== '4h' || plan.symbol !== 'BTCUSDT' || plan.toExclusive !== P.END ||
      P.objectHash(plan.sources) !== P.objectHash(sourceHashes()) || P.objectHash(plan.specs) !== P.objectHash(R.SPECS) ||
      plan.engineHash !== engineHash(path.join(DIR, 'engine'))) throw Error('Plan1 source/protocol pin changed');
  if (plan.inputFile !== path.relative(ROOT, INPUT) || P.hash(fs.readFileSync(INPUT)) !== plan.inputHash) throw Error('Plan1 input pin changed');
  const admission = P.verified(DIR, 'admission.json');
  if (!admission.passed) throw Error('Plan1 engine not admitted');
  return plan;
}
function weeklyDifference(a, b) {
  const rows = a.map(p => ({time: p.time, net: p.net}));
  rows.push(...b.map(p => ({time: p.time, net: -p.net})));
  return rows;
}
function run() {
  const plan = verify();
  if (fs.existsSync(path.join(DIR, 'results.json'))) {
    const completion = P.verified(DIR, 'completion.json');
    for (const [name, digest] of Object.entries(completion.files)) {
      if (P.hash(fs.readFileSync(path.join(DIR, name))) !== digest) throw Error('Plan1 completed output changed');
    }
    if (completion.planHash !== P.objectHash(plan)) throw Error('Plan1 completion plan changed');
    console.log('Plan1 completed results preserved'); return;
  }
  const started = Date.now(), dataset = JSON.parse(fs.readFileSync(INPUT));
  const engine = path.join(DIR, 'engine'), protocol = require(path.join(engine, 'core/research/btcProtocol'));
  P.checkInput(dataset, protocol);
  const ledgerFile = path.join(DIR, 'trials.jsonl');
  const ledger = fs.existsSync(ledgerFile) ? fs.readFileSync(ledgerFile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
  if (new Set(ledger.map(r => r.identity)).size !== ledger.length) throw Error('Plan1 duplicate trial ledger entry');
  function evaluate(spec, scenario, from, to, role) {
    if (Date.now() - started > plan.batchLimits.maximumRunHours * 3600000) throw Error('Plan1 run budget exhausted; saved cells preserved');
    P.range(from, to, false);
    const identity = P.objectHash({plan: P.objectHash(plan), spec, scenario, from, to, role});
    const name = 'cell-' + identity.slice(0, 24) + '.json';
    const result = P.cell(DIR, name, identity, () => {
      status({phase: 'running', spec: spec.id, scenario: scenario.id, role, from, to, cellsCompleted: ledger.length});
      console.log(role + ': ' + spec.id + ' / ' + scenario.id);
      const child = spawnSync(process.execPath, ['--max-old-space-size=1024', __filename, 'cell-worker'], {
        cwd: ROOT, windowsHide: true, encoding: 'utf8', timeout: plan.batchLimits.maximumWallSecondsPerCell * 1000,
        maxBuffer: 32 * 1024 * 1024, input: JSON.stringify({spec, scenario, from, to, role}),
        env: {...process.env, ZGUA_LOCAL_ONLY: '1'}});
      if (child.error || child.status !== 0) throw Error('Plan1 isolated cell failed; audit required: ' + (child.error?.message || child.stderr));
      return JSON.parse(child.stdout);
    });
    if (!ledger.some(r => r.identity === identity)) {
      const entry = {at: new Date().toISOString(), identity, file: name, resultHash: P.hash(fs.readFileSync(path.join(DIR, name))),
        spec: spec.id, scenario: scenario.id, role, from, to, trades: result.metrics.trades,
        grossPct: result.metrics.grossPct, feesOnlyPct: result.metrics.feesOnlyPct, netPct: result.metrics.netPct};
      fs.appendFileSync(ledgerFile, JSON.stringify(entry) + '\n'); ledger.push(entry);
    } else if (ledger.find(r => r.identity === identity).resultHash !== P.hash(fs.readFileSync(path.join(DIR, name)))) throw Error('Plan1 ledger result mismatch');
    return result;
  }
  const full = [];
  for (const spec of R.SPECS) for (const scenario of P.SCENARIOS) full.push(evaluate(spec, scenario, P.FROM, P.END, 'full-development'));
  const baseControl = full.find(r => r.spec.id === 'Btc4hPlan1BreakoutControlV1' && r.scenario === 'base');
  const trendControl = full.find(r => r.spec.id === 'Btc4hPlan1TrendControlV1' && r.scenario === 'base');
  if (baseControl.metrics.trades !== 142 || Math.abs(baseControl.metrics.netPct - 5.204569) > .0001 ||
      trendControl.metrics.trades !== 154 || Math.abs(trendControl.metrics.netPct - (-.717412)) > .0001) throw Error('Plan1 old control reproduction failed');
  const screens = R.SPECS.map(spec => {
    const rows = full.filter(r => r.spec.id === spec.id), base = rows.find(r => r.scenario === 'base');
    const interval = P.blockInterval(base.metrics.pnl, P.FROM, P.END);
    const incremental = spec.compressionBars ? P.blockInterval(weeklyDifference(base.metrics.pnl, baseControl.metrics.pnl), P.FROM, P.END) : null;
    return {spec, rows: rows.map(({trades, ...r}) => r), interval, incremental, gate: P.gates(rows, interval, incremental)};
  });
  const survivors = screens.filter(s => s.gate.pass).map(s => s.spec.id);
  const rolling = survivors.length ? runRolling(evaluate, dataset, survivors) : {status: 'skipped-no-initial-qualifier', rows: [],
    reason: 'Predeclared early rejection saves compute. No rolling/future result is asserted.'};
  const market = dataset.signals.filter(b => b.time >= P.FROM && b.time < P.END), first = market[0].open, last = market.at(-1).close;
  const passive = P.SCENARIOS.map(s => {
    const entry = first * (1 + s.slipPct / 100), qty = 10000 / (entry * (1 + s.feePct / 100)), exit = last * (1 - s.slipPct / 100);
    const gross = qty * (last - first), fees = qty * (entry + exit) * s.feePct / 100, slip = qty * ((entry - first) + (last - exit));
    return {scenario: s.id, grossPct: gross / 100, feesOnlyPct: (gross - fees) / 100, netPct: (gross - fees - slip) / 100,
      exposurePct: 100, note: 'One entry/terminal close, no risk matching. Delay scenario is not applied to passive buy-and-hold.'};
  });
  verify();
  const results = {at: new Date().toISOString(), planHash: P.objectHash(plan), symbol: 'BTCUSDT', timeframe: '4h', market: 'spot',
    paperOnly: true, developmentOnly: true, independentValidationRead: false, reservedHoldoutConsumed: false,
    fullScreens: screens, initialSurvivors: survivors, rolling, buyAndHold: passive, cashReturnPct: 0,
    candidatesForManualResearchReview: rolling.qualifiers || [], candidatePromotion: false, evaluatedCells: ledger.length,
    notes: ['Gross is cost attribution on the costed position path; actual account fees unverified.',
      'Previously inspected history is development even for chronological folds. No qualification for live trading.',
      'No lifetime multiple-testing correction is claimed. No 1h/15m strategy tested.',
      'Risk curve combines close and adverse intrabar marks; OHLC path, actual fills and capacity remain unverified.']};
  P.writeOnce(DIR, 'results.json', results);
  P.writeOnce(DIR, 'trial-registry.json', {batch: plan.version, sources: plan.sources, inputHash: plan.inputHash,
    previousResearch: {knownEarlierCampaignBacktests: 31750, completeLifetimeTrialCountKnown: false,
      note: 'Earlier trials are not pooled as new independent samples; this is the first Plan1 batch, not a reset of prior selection history.'},
    ledgerHash: P.hash(fs.readFileSync(ledgerFile)), allTrials: ledger});
  const table = ['# BTC Plan 1: 4h Historical Batch', '', 'Reused BTCUSDT spot development only; not independent validation or trading approval.', '',
    '| Specification | N | Gross | Fees Only | Net | Double Net | Delay Net | Initial Gate |', '|---|---:|---:|---:|---:|---:|---:|---|'];
  const fmt = x => x === null ? 'unavailable' : x.toFixed(3) + '%';
  for (const s of screens) {
    const b = s.rows.find(r => r.scenario === 'base').metrics;
    table.push(`| ${s.spec.id} | ${b.trades} | ${fmt(b.grossPct)} | ${fmt(b.feesOnlyPct)} | ${fmt(b.netPct)} | ${fmt(s.rows.find(r => r.scenario === 'double-cost').metrics.netPct)} | ${fmt(s.rows.find(r => r.scenario === 'delay-4h').metrics.netPct)} | ${s.gate.pass ? 'Pass to rolling review' : s.gate.failures.join(', ')} |`);
  }
  table.push('', 'Global spot reference fees 0.1% per side; modeled slippage 2 bps per side. Doubled costs double both. EU 0.25% sensitivity is in JSON. Actual fees unverified.',
    '', `Rolling stage: ${rolling.status}. Evaluated cells: ${ledger.length}. No new observer, live orders, leverage or collection extension.`);
  fs.writeFileSync(path.join(DIR, 'results.md'), table.join('\n'), {flag: 'wx'});
  P.writeOnce(DIR, 'completion.json', {at: new Date().toISOString(), planHash: P.objectHash(plan),
    files: Object.fromEntries(['results.json', 'results.json.receipt.json', 'results.md', 'trial-registry.json', 'trial-registry.json.receipt.json', 'trials.jsonl'].map(name => [name, P.hash(fs.readFileSync(path.join(DIR, name)))]))});
  status({phase: 'completed', cellsCompleted: ledger.length, initialSurvivors: survivors, manualReviewCandidates: results.candidatesForManualResearchReview});
  console.log(JSON.stringify({phase: 'completed', cells: ledger.length, initialSurvivors: survivors, rolling: rolling.status}));
}
function dailyVol(points) {
  const changes = []; let prior = 10000;
  for (const p of points) { changes.push(p.equity / prior - 1); prior = p.equity; }
  if (changes.length < 30) return null;
  const mean = changes.reduce((s, x) => s + x, 0) / changes.length;
  return Math.sqrt(changes.reduce((s, x) => s + (x - mean) ** 2, 0) / (changes.length - 1));
}
function benchmark(dataset, fold, training, scenario) {
  const days = new Map();
  for (const b of dataset.signals.filter(b => b.time >= fold.trainFrom && b.time < fold.from)) days.set(Math.floor(b.time / P.DAY), b.close);
  const values = [...days].map(([day, close]) => ({day, equity: close / dataset.signals.find(b => b.time >= fold.trainFrom).open * 10000}));
  const marketVol = dailyVol(values), strategyVol = dailyVol(training.metrics.dailyEquity);
  if (!(marketVol > 0) || strategyVol === null) throw Error('Plan1 training-only benchmark volatility unavailable');
  const fraction = Math.min(1, Math.max(0, strategyVol / marketVol));
  const bars = dataset.signals.filter(b => b.time >= fold.from && b.time < fold.to), fee = scenario.feePct / 100, slip = scenario.slipPct / 100;
  const qty = fraction * 10000 / (bars[0].open * (1 + slip) * (1 + fee));
  const end = qty * bars.at(-1).close * (1 - slip) * (1 - fee);
  const marked = new Map(), cash = 10000 * (1 - fraction);
  for (const b of bars) marked.set(Math.floor(Math.min(fold.to - 1, b.time + 14400) / P.DAY), {time: Math.min(fold.to - 1, b.time + 14400), equity: cash + qty * b.close});
  const daily = [...marked.values()]; daily[daily.length - 1].equity = cash + end;
  let prior = 10000;
  const pnl = daily.map(p => { const net = p.equity - prior; prior = p.equity; return {time: p.time, net}; });
  return {fraction, netCurrency: end - fraction * 10000, pnl,
    note: 'Exposure chosen on training daily volatility only, <=100%; realized later volatility need not match. One entry/terminal close.'};
}
function runRolling(evaluate, dataset, survivors) {
  const rows = [], selected = [], scenarios = P.SCENARIOS.filter(s => s.id !== 'eu-fee-sensitivity');
  for (const fold of P.folds()) {
    const training = R.SPECS.map(spec => evaluate(spec, scenarios[0], fold.trainFrom, fold.from, 'rolling-training'));
    const pick = P.select(training); selected.push({fold, trainingSelected: pick});
    for (const spec of R.SPECS) for (const s of scenarios.filter(s => s.id === 'base' || survivors.includes(spec.id))) {
      const result = evaluate(spec, s, fold.from, fold.to, 'rolling-test');
      const control = benchmark(dataset, fold, training.find(t => t.spec.id === spec.id), s);
      let prior = 10000;
      const strategyDaily = result.metrics.dailyEquity.map(p => { const net = p.equity - prior; prior = p.equity; return {time: Math.min(fold.to - 1, p.day * P.DAY), net}; });
      rows.push({spec: spec.id, scenario: s.id, fold, metrics: result.metrics, benchmark: control,
        excess: weeklyDifference(strategyDaily, control.pnl)});
    }
  }
  const assessments = survivors.map(id => {
    const base = rows.filter(r => r.spec === id && r.scenario === 'base'), pnl = base.flatMap(r => r.metrics.pnl);
    const wins = pnl.reduce((s, p) => s + Math.max(0, p.net), 0), losses = pnl.reduce((s, p) => s + Math.max(0, -p.net), 0);
    const absolute = P.blockInterval(pnl, base[0].fold.from, P.END), incremental = P.blockInterval(base.flatMap(r => r.excess), base[0].fold.from, P.END);
    const failures = [];
    if (pnl.length < 100) failures.push('insufficient_rolling_trades');
    if (!(losses ? wins / losses >= 1.2 : wins > 0)) failures.push('rolling_profit_factor');
    if (!(R.median(base.map(r => r.metrics.netPct || 0)) > 0)) failures.push('rolling_median_fold');
    if (base.some(r => r.metrics.drawdownPct > 15)) failures.push('rolling_drawdown');
    if (!(absolute.lowerPct > 0)) failures.push('rolling_adjusted_absolute_bound');
    if (!(incremental.lowerPct > 0)) failures.push('rolling_adjusted_risk_matched_incremental_bound');
    for (const s of ['double-cost', 'delay-4h']) if (!(rows.filter(r => r.spec === id && r.scenario === s).reduce((sum, r) => sum + (r.metrics.netPct || 0), 0) > 0)) failures.push('rolling_stress_' + s);
    return {id, absolute, incremental, failures, pass: !failures.length};
  });
  return {status: 'completed-development-only', rows, selected, assessments, qualifiers: assessments.filter(x => x.pass).map(x => x.id),
    note: 'Fixed-capital fold diagnostics, not independently unseen OOS evidence; no strategy deployment or fresh observer.'};
}
function main(command) {
  if (process.env.ZGUA_LOCAL_ONLY !== '1') throw Error('Plan1 requires ZGUA_LOCAL_ONLY=1');
  if (!['prepare', 'run', 'status', 'cell-worker'].includes(command) || process.argv.length !== 3) throw Error('Use prepare, run or status without extra arguments');
  if (command === 'cell-worker') {
    disableNetwork();
    const plan = verify(), job = JSON.parse(fs.readFileSync(0, 'utf8'));
    P.range(job.from, job.to, false);
    const spec = R.SPECS.find(s => s.id === job.spec?.id), scenario = P.SCENARIOS.find(s => s.id === job.scenario?.id);
    const scheduled = job.role === 'full-development' ? job.from === P.FROM && job.to === P.END :
      P.folds().some(f => job.role === 'rolling-training' ? job.from === f.trainFrom && job.to === f.from && scenario?.id === 'base' :
        job.role === 'rolling-test' && job.from === f.from && job.to === f.to && scenario?.id !== 'eu-fee-sensitivity');
    if (!scheduled || !spec || !scenario || P.objectHash(spec) !== P.objectHash(job.spec) || P.objectHash(scenario) !== P.objectHash(job.scenario) ||
        !['full-development', 'rolling-training', 'rolling-test'].includes(job.role)) throw Error('Plan1 worker job scope');
    const input = JSON.parse(fs.readFileSync(INPUT)), engine = path.join(DIR, 'engine');
    const rules = require(path.join(engine, 'core/strategies/btc15m')), candidate = rules.candidates().find(c => c.id === spec.id);
    if (!candidate || plan.timeframe !== '4h') throw Error('Plan1 worker candidate mismatch');
    const bars = input.signals.filter(b => b.time >= job.from - P.WARMUP && b.time < job.to);
    const lower = input.execution.filter(b => b.time >= bars[0].time && b.time < job.to);
    const output = require(path.join(engine, 'core/backtest')).runBacktestOnCandles({source: 'bybit_spot', symbol: 'BTCUSDT', strategy: candidate.strategy,
      interval: '4h', executionInterval: '5m', candles: bars, executionCandles: lower, regimeCandles: [], tradeStartTime: job.from,
      params: {...candidate.params, strictResearch: true, shortMode: false, reversionDirection: 'long', accountEquity: 10000,
        riskPct: .0025, maxPositionPct: 100, maxNotional: 10000, fillModel: 'next-open',
        feePct: scenario.feePct, slippagePct: scenario.slipPct, entryDelayBars: scenario.delay}});
    process.stdout.write(JSON.stringify({spec, scenario: scenario.id, role: job.role, from: job.from, to: job.to,
      metrics: P.metrics(output, job.from, job.to), trades: output.tradeList}));
    return;
  }
  if (command === 'status') { console.log(fs.readFileSync(path.join(DIR, 'status.json'), 'utf8')); return; }
  fs.mkdirSync(DIR, {recursive: true});
  P.lock(DIR, () => {
    try { return command === 'prepare' ? prepare() : run(); }
    catch (error) { status({phase: 'failed-audit-required', attentionRequired: true, error: error.message}); throw error; }
  });
}
function disableNetwork() {
  const blocked = () => { throw Error('Plan1 worker network disabled'); };
  global.fetch = blocked; global.WebSocket = class { constructor() { blocked(); } };
  for (const module of ['node:http', 'node:https']) { const api = require(module); api.request = blocked; api.get = blocked; }
  const net = require('node:net'); net.connect = blocked; net.createConnection = blocked;
}
if (require.main === module) { try { main(process.argv[2]); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = {engineHash, dailyVol, benchmark, weeklyDifference, runRolling, disableNetwork};
