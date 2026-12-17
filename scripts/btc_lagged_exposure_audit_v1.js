'use strict';
const fs = require('node:fs'), path = require('node:path');
const P = require('./btc_plan1_policy_v1'), Marks = require('./btc_breakout_benchmark_math_v1');
const Trading = require('./btc_monthly_benchmark_math_v1'), L = require('./btc_lagged_exposure_math_v1');
const {engineHash, disableNetwork} = require('./btc_plan1_v1');
const ROOT = path.resolve(__dirname, '..'), BASE = path.join(ROOT, 'reports/research-campaigns');
const DIR = path.join(BASE, 'btc-lagged-exposure-audit-v1');
const INPUT = path.join(ROOT, 'reports/research-campaigns/btc-fixed-history-v1/4h/input.json');
const FROM = Date.parse('2023-01-01T00:00:00Z') / 1000;
const SOURCES = ['scripts/btc_lagged_exposure_audit_v1.js', 'scripts/btc_lagged_exposure_math_v1.js',
  'tests/btc_lagged_exposure_audit_v1.js', 'docs/btc-lagged-exposure-audit-v1.md',
  'scripts/btc_breakout_benchmark_math_v1.js', 'scripts/btc_monthly_benchmark_math_v1.js'];
const hashes = () => Object.fromEntries(SOURCES.map(f => [f, P.hash(fs.readFileSync(path.join(ROOT, f)))]));
function checkFiles(dir, entries) {
  for (const [file, hash] of Object.entries(entries)) if (P.hash(fs.readFileSync(path.join(dir, file))) !== hash) throw Error('Pinned artifact changed: ' + file);
}
function completed(name) {
  const dir = path.join(BASE, name), plan = P.verified(dir, 'plan.json');
  const result = P.verified(dir, 'results.json'), completion = P.verified(dir, 'completion.json'), id = P.objectHash(plan);
  if (result.planHash !== id || completion.planHash !== id) throw Error('Parent identity changed: ' + name);
  checkFiles(ROOT, plan.sources); checkFiles(dir, completion.files);
  return {plan, result, completion, id};
}
function inputs() {
  const monthly = completed('btc-monthly-benchmark-audit-v1'), original = completed('btc-breakout-benchmark-audit-v1');
  const parent = completed('btc-plan1-4h-v1');
  if (monthly.plan.pins.originalPlanHash !== original.id || monthly.plan.pins.originalResultHash !== P.objectHash(original.result) ||
      monthly.plan.pins.originalCompletionHash !== P.objectHash(original.completion) ||
      original.plan.pins.parentPlanHash !== parent.id || original.plan.pins.parentCompletionHash !== P.objectHash(parent.completion) ||
      original.result.symbol !== 'BTCUSDT' || original.result.timeframe !== '4h' || original.result.market !== 'spot' ||
      original.result.evaluationFrom !== FROM || original.result.evaluationToExclusive !== P.END ||
      monthly.result.from !== FROM || monthly.result.toExclusive !== P.END ||
      original.result.reservedHoldoutConsumed !== false || monthly.result.reservedHoldoutConsumed !== false) throw Error('Parent lineage/scope mismatch');
  const engine = path.join(BASE, 'btc-plan1-4h-v1/engine');
  if (engineHash(engine) !== parent.plan.engineHash || parent.plan.inputFile.replace(/\\/g, '/') !== path.relative(ROOT, INPUT).replace(/\\/g, '/')) throw Error('Engine/input allowlist changed');
  const cellFile = original.plan.pins.cellFile;
  if (!/^cell-[a-f0-9]{24}\.json$/.test(cellFile)) throw Error('Cell allowlist mismatch');
  const cellPath = path.join(BASE, 'btc-plan1-4h-v1', cellFile), cell = P.verified(path.dirname(cellPath), path.basename(cellPath));
  if (P.hash(fs.readFileSync(cellPath)) !== original.plan.pins.cellHash || cell.spec.id !== 'Btc4hPlan1BreakoutControlV1' ||
      cell.scenario !== 'base' || cell.from !== P.FROM || cell.to !== P.END) throw Error('Original control changed');
  const raw = fs.readFileSync(INPUT);
  if (P.hash(raw) !== parent.plan.inputHash || parent.plan.inputHash !== original.plan.pins.inputHash ||
      monthly.plan.pins.inputHash !== parent.plan.inputHash) throw Error('Allowed input changed');
  const input = JSON.parse(raw); P.checkInput(input, require(path.join(engine, 'core/research/btcProtocol')));
  return {original: original.result, monthly: monthly.result, cell, input, pins: {
    originalResultHash: P.objectHash(original.result), monthlyResultHash: P.objectHash(monthly.result),
    originalPlanHash: original.id, monthlyPlanHash: monthly.id, parentPlanHash: parent.id,
    cellHash: original.plan.pins.cellHash, inputHash: parent.plan.inputHash}};
}
function verify() {
  const plan = P.verified(DIR, 'plan.json'), data = inputs();
  if (P.objectHash(plan.sources) !== P.objectHash(hashes()) || P.objectHash(plan.pins) !== P.objectHash(data.pins) ||
      plan.from !== FROM || plan.to !== P.END || plan.lagSeconds !== L.DAY || !plan.admission.passed) throw Error('Audit registration changed');
  return {plan, ...data};
}
function prepare() {
  if (fs.existsSync(path.join(DIR, 'plan.json'))) { verify(); console.log('Lagged-exposure registration preserved'); return; }
  const data = inputs(), admission = require('../tests/btc_lagged_exposure_audit_v1').run();
  fs.writeFileSync(path.join(DIR, 'prepare.attempt.json'), JSON.stringify({at: new Date().toISOString(), sources: hashes(), pins: data.pins}), {flag: 'wx'});
  const plan = {at: new Date().toISOString(), version: 'btc-lagged-exposure-audit-v1', sources: hashes(), pins: data.pins,
    symbol: 'BTCUSDT', timeframe: '4h', market: 'spot', paperOnly: true, developmentOnly: true,
    from: FROM, to: P.END, lagSeconds: L.DAY, source: 'prior UTC midnight pretrade breakout market-value/net-equity exposure',
    feePctPerSide: .1, slippagePctPerSide: .02, actualFeesVerified: false, admission,
    benchmarkVariationSequenceClosedAfterThis: true, automaticNextStage: false, strategyQualified: false};
  const snapshot = path.join(DIR, 'source-snapshot'); fs.mkdirSync(snapshot);
  for (const file of SOURCES) fs.copyFileSync(path.join(ROOT, file), path.join(snapshot, file.replace(/[\\/]/g, '_')), fs.constants.COPYFILE_EXCL);
  P.writeOnce(DIR, 'plan.json', plan); console.log('Lagged-exposure audit registered before evaluation');
}
function evaluate(data) {
  const {plan, original, monthly, cell, input} = data, days = original.dailyMarks.strategy;
  if (days[0].time !== FROM || days.at(-1).time !== P.END) throw Error('Daily comparison boundary changed');
  const closes = new Map(input.signals.map(b => [b.time + 14400, b.close])), opens = new Map(input.signals.map(b => [b.time, b.open]));
  const exposures = new Map();
  for (let time = FROM - L.DAY; time < P.END; time += L.DAY) {
    const price = closes.get(time), mark = Marks.strategyMark(cell.trades, time, price, P.END);
    const exposure = L.sourceExposure(cell.trades, time, price, mark.net, P.END);
    exposures.set(time, exposure);
    if (time >= FROM) {
      const saved = days.find(d => d.time === time);
      if (!saved || Math.abs(mark.net - saved.net) > 1e-8) throw Error('Original equity mark changed');
    }
  }
  const lagged = L.simulate(days, opens, exposures, plan.feePctPerSide, plan.slippagePctPerSide);
  const laggedMetrics = Marks.performance(lagged.rows), strategyMetrics = Marks.performance(days);
  if (Math.abs(strategyMetrics.netPct - original.strategy.netPct) > 1e-10) throw Error('Original strategy performance changed');
  if (lagged.decisions.some(d => d.sourceTime >= d.time || d.time - d.sourceTime !== L.DAY) || lagged.decisions.length !== days.length - 1) throw Error('Causal decision mismatch');
  const comparisons = [
    {name: 'Unchanged BTCUSDT 4h breakout', metrics: strategyMetrics, exposure: monthly.exposure.strategy},
    {name: 'Original held BTC/cash', metrics: monthly.originalHeldPassive, exposure: monthly.exposure.originalHeldPassive},
    {name: 'Monthly BTC/cash', metrics: monthly.monthlyPassive, exposure: monthly.exposure.monthlyPassive},
    {name: '24h-lagged breakout exposure', metrics: laggedMetrics, exposure: Trading.exposure(lagged.rows.slice(1, -1).map(r => r.btcWeight))}
  ];
  return {comparisons, originalStrategyCounts: original.counts, laggedCounts: {
    decisions: lagged.decisions.length, executionsIncludingTerminal: lagged.trades.length,
    buys: lagged.trades.filter(t => t.side === 'buy').length, sells: lagged.trades.filter(t => t.side === 'sell').length},
    laggedFeesCurrency: lagged.feesCurrency, laggedSlippageCurrency: lagged.slippageCurrency,
    descriptiveNetDifferencePct: strategyMetrics.netPct - laggedMetrics.netPct,
    realizedStrategyToLaggedVolatilityRatio: strategyMetrics.dailyNetVolatility / laggedMetrics.dailyNetVolatility,
    laggedDecisions: lagged.decisions, laggedExecutions: lagged.trades, laggedDailyMarks: lagged.rows};
}
function run() {
  const data = verify(), identity = P.objectHash(data.plan);
  if (fs.existsSync(path.join(DIR, 'results.json'))) {
    const old = P.verified(DIR, 'results.json'), completion = P.verified(DIR, 'completion.json');
    if (old.planHash !== identity || completion.planHash !== identity) throw Error('Completed identity changed');
    checkFiles(DIR, completion.files); console.log('Lagged-exposure result preserved; no rescoring'); return;
  }
  fs.writeFileSync(path.join(DIR, 'evaluation.attempt.json'), JSON.stringify({at: new Date().toISOString(), planHash: identity}), {flag: 'wx'});
  const calculated = evaluate(data); verify();
  const report = {at: new Date().toISOString(), planHash: identity, symbol: 'BTCUSDT', timeframe: '4h', market: 'spot',
    paperOnly: true, developmentOnly: true, independentValidation: false, reservedHoldoutConsumed: false,
    validationRead: false, strategyQualified: false, originalGatesUnchanged: true, benchmarkVariationSequenceClosed: true,
    automaticNextStage: false, from: FROM, toExclusive: P.END,
    costs: {feePctPerSide: .1, slippageBpsPerSide: 2, actualAccountVerified: false}, ...calculated,
    limitations: ['Delayed strategy allocation copy, not an independent or exactly exposure/risk-matched baseline.',
      '24h lag and daily aggregation change exposures and omit intraday timing; differences are not causal proof of timing alpha.',
      'All history reused; comparison was motivated by earlier inspected benchmarks. No significance or trading qualification.',
      'Exact post-cost weights at modeled opens assume idealized execution, not real fills or available liquidity.',
      'Gross/fees-only attribute costed quantities. Daily sampled exposure/DD omit intraday changes.',
      'Benchmark variations stop here; await frozen study assessments without tuning or reserved-data access.']};
  P.writeOnce(DIR, 'results.json', report);
  const fmt = x => x.toFixed(3) + '%';
  const lines = ['# BTCUSDT 4h Lagged Exposure Audit', '',
    'January 1, 2023 through October 6, 2025 exclusive. Reused development; no independent validation.', '',
    '| Path | Gross | Fees Only | Net | Daily-Close DD | Daily Volatility |', '|---|---:|---:|---:|---:|---:|'];
  for (const c of report.comparisons) { const m = c.metrics;
    lines.push(`| ${c.name} | ${fmt(m.grossPct)} | ${fmt(m.feesOnlyPct)} | ${fmt(m.netPct)} | ${fmt(m.dailyCloseDrawdownPct)} | ${fmt(m.dailyNetVolatility * 100)} |`);
  }
  lines.push('', `Lagged control executions: ${report.laggedCounts.executionsIncludingTerminal}; daily decisions: ${report.laggedCounts.decisions}.`,
    'Assumed Bybit global spot fees 0.1%/side, modeled slippage 2 bps/side. Actual account fees unverified.',
    'Full costs, ledger, source-observation times and sampled exposure in results.json. No strategy qualification.',
    'This is a delayed allocation copy, not independent timing evidence. Benchmark variations stop here.');
  fs.writeFileSync(path.join(DIR, 'results.md'), lines.join('\n'), {flag: 'wx'});
  P.writeOnce(DIR, 'completion.json', {at: new Date().toISOString(), planHash: identity,
    files: Object.fromEntries(['results.json', 'results.json.receipt.json', 'results.md', 'evaluation.attempt.json'].map(f => [f, P.hash(fs.readFileSync(path.join(DIR, f)))]))});
  console.log(JSON.stringify({phase: 'completed-descriptive-audit', comparisons: report.comparisons,
    laggedCounts: report.laggedCounts, fees: report.laggedFeesCurrency, slippage: report.laggedSlippageCurrency,
    netDifferencePct: report.descriptiveNetDifferencePct, strategyQualified: false, benchmarkVariationsClosed: true}));
}
module.exports = {evaluate};
if (require.main === module) {
  try {
    if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 3 || !['prepare', 'run'].includes(process.argv[2])) throw Error('Use local-only prepare or run without extra arguments');
    disableNetwork(); fs.mkdirSync(DIR, {recursive: true});
    P.lock(DIR, () => process.argv[2] === 'prepare' ? prepare() : run());
  } catch (e) { console.error(e.stack); process.exitCode = 1; }
}
