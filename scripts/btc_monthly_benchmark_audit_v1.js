'use strict';
const fs = require('node:fs'), path = require('node:path');
const P = require('./btc_plan1_policy_v1'), Original = require('./btc_breakout_benchmark_math_v1');
const M = require('./btc_monthly_benchmark_math_v1'), {engineHash, disableNetwork} = require('./btc_plan1_v1');
const ROOT = path.resolve(__dirname, '..'), BASE = path.join(ROOT, 'reports/research-campaigns');
const OLD = path.join(BASE, 'btc-breakout-benchmark-audit-v1'), DIR = path.join(BASE, 'btc-monthly-benchmark-audit-v1');
const INPUT = path.join(ROOT, 'reports/research-campaigns/btc-fixed-history-v1/4h/input.json');
const FROM = Date.parse('2023-01-01T00:00:00Z') / 1000;
const SOURCES = ['scripts/btc_monthly_benchmark_audit_v1.js', 'scripts/btc_monthly_benchmark_math_v1.js',
  'tests/btc_monthly_benchmark_audit_v1.js', 'docs/btc-monthly-benchmark-audit-v1.md',
  'scripts/btc_breakout_benchmark_math_v1.js', 'tests/btc_breakout_benchmark_audit_v1.js',
  'scripts/btc_plan1_policy_v1.js', 'scripts/btc_plan1_rules_v1.js', 'scripts/btc_plan1_v1.js'];
const hashes = () => Object.fromEntries(SOURCES.map(f => [f, P.hash(fs.readFileSync(path.join(ROOT, f)))]));
function checkFiles(dir, entries) {
  for (const [file, digest] of Object.entries(entries)) if (P.hash(fs.readFileSync(path.join(dir, file))) !== digest) throw Error('Pinned artifact changed: ' + file);
}
function inputs() {
  const oldPlan = P.verified(OLD, 'plan.json'), oldCompletion = P.verified(OLD, 'completion.json'), oldResult = P.verified(OLD, 'results.json');
  const id = P.objectHash(oldPlan);
  if (oldCompletion.planHash !== id || oldResult.planHash !== id || oldResult.symbol !== 'BTCUSDT' ||
      oldResult.timeframe !== '4h' || oldResult.market !== 'spot' || oldResult.evaluationFrom !== FROM ||
      oldResult.evaluationToExclusive !== P.END || oldResult.reservedHoldoutConsumed !== false) throw Error('Original audit scope mismatch');
  checkFiles(ROOT, oldPlan.sources); checkFiles(OLD, oldCompletion.files);
  const parent = path.join(BASE, 'btc-plan1-4h-v1'), plan = P.verified(parent, 'plan.json'), completion = P.verified(parent, 'completion.json');
  if (P.objectHash(plan) !== oldPlan.pins.parentPlanHash || P.objectHash(completion) !== oldPlan.pins.parentCompletionHash ||
      completion.planHash !== P.objectHash(plan) || engineHash(path.join(parent, 'engine')) !== plan.engineHash ||
      plan.inputFile.replace(/\\/g, '/') !== path.relative(ROOT, INPUT).replace(/\\/g, '/')) throw Error('Original Plan1 lineage changed');
  checkFiles(ROOT, plan.sources); checkFiles(parent, completion.files);
  const cellFile = oldPlan.pins.cellFile;
  if (!/^cell-[a-f0-9]{24}\.json$/.test(cellFile)) throw Error('Cell allowlist mismatch');
  const cell = P.verified(parent, cellFile);
  if (P.hash(fs.readFileSync(path.join(parent, cellFile))) !== oldPlan.pins.cellHash ||
      cell.spec.id !== 'Btc4hPlan1BreakoutControlV1' || cell.scenario !== 'base') throw Error('Original control changed');
  const raw = fs.readFileSync(INPUT);
  if (P.hash(raw) !== oldPlan.pins.inputHash || plan.inputHash !== oldPlan.pins.inputHash) throw Error('Allowed input hash changed');
  const input = JSON.parse(raw); P.checkInput(input, require(path.join(parent, 'engine/core/research/btcProtocol')));
  return {oldResult, cell, input, pins: {originalPlanHash: id, originalCompletionHash: P.objectHash(oldCompletion),
    originalResultHash: P.objectHash(oldResult), inputHash: oldPlan.pins.inputHash, cellHash: oldPlan.pins.cellHash}};
}
function verify() {
  const data = inputs(), plan = P.verified(DIR, 'plan.json');
  if (P.objectHash(plan.sources) !== P.objectHash(hashes()) || P.objectHash(plan.pins) !== P.objectHash(data.pins) ||
      plan.from !== FROM || plan.to !== P.END || !plan.admission.passed || plan.targetFraction !== data.oldResult.allocation.fraction) throw Error('Monthly audit identity changed');
  return {plan, ...data};
}
function prepare() {
  if (fs.existsSync(path.join(DIR, 'plan.json'))) { verify(); console.log('Monthly audit registration preserved'); return; }
  const data = inputs(), admission = require('../tests/btc_monthly_benchmark_audit_v1').run();
  fs.writeFileSync(path.join(DIR, 'prepare.attempt.json'), JSON.stringify({at: new Date().toISOString(), sources: hashes(), pins: data.pins}), {flag: 'wx'});
  const plan = {at: new Date().toISOString(), version: 'btc-monthly-benchmark-audit-v1', sources: hashes(), pins: data.pins,
    targetFraction: data.oldResult.allocation.fraction, from: FROM, to: P.END, symbol: 'BTCUSDT', timeframe: '4h', market: 'spot',
    paperOnly: true, developmentOnly: true, schedule: 'first calendar-month open; no endpoint rebalance',
    feePctPerSide: .1, slippagePctPerSide: .02, actualFeesVerified: false, admission,
    strategyQualified: false, automaticNextStage: false};
  const snapshot = path.join(DIR, 'source-snapshot'); fs.mkdirSync(snapshot);
  for (const file of SOURCES) fs.copyFileSync(path.join(ROOT, file), path.join(snapshot, file.replace(/[\\/]/g, '_')), fs.constants.COPYFILE_EXCL);
  P.writeOnce(DIR, 'plan.json', plan); console.log('Monthly benchmark registered before evaluation');
}
function evaluate(plan, oldResult, cell, input) {
  const days = oldResult.dailyMarks.strategy, opens = new Map(input.signals.map(b => [b.time, b.open]));
  if (days[0].time !== FROM || days.at(-1).time !== P.END) throw Error('Daily comparison scope changed');
  const monthly = M.monthly(days, opens, plan.targetFraction, plan.feePctPerSide, plan.slippagePctPerSide);
  const strategy = Original.performance(days), held = Original.performance(oldResult.dailyMarks.passive);
  if (Math.abs(strategy.netPct - oldResult.strategy.netPct) > 1e-10 || Math.abs(held.netPct - oldResult.trainingVolatilitySizedPassive.netPct) > 1e-10) throw Error('Original performance mismatch');
  const middle = days.slice(1, -1);
  const strategyExposure = M.exposure(middle.map(d => {
    const active = cell.trades.filter(t => t.entryFillTime < d.time && (/End of data/.test(t.exitReason) ? d.time < P.END : t.exitFillTime >= d.time));
    if (active.length > 1) throw Error('Overlapping control exposure');
    return active.length ? active[0].size * d.price / d.net : 0;
  }));
  const firstOpen = opens.get(FROM), q = plan.targetFraction * 10000 / (firstOpen * 1.0002 * 1.001), cash = 10000 * (1 - plan.targetFraction);
  const heldExposure = M.exposure(middle.map(d => q * d.price / (cash + q * d.price)));
  const stats = Original.performance(monthly.rows);
  const yearContributions = [];
  for (let year = 2023; year <= 2025; year++) {
    const a = Date.UTC(year, 0, 1) / 1000, b = Math.min(P.END, Date.UTC(year + 1, 0, 1) / 1000);
    const x = monthly.rows.find(r => r.time === a), y = monthly.rows.find(r => r.time === b);
    yearContributions.push({year, partialYear: b === P.END, grossPct: (y.gross - x.gross) / 100,
      feesOnlyPct: (y.feesOnly - x.feesOnly) / 100, netPct: (y.net - x.net) / 100});
  }
  return {strategy, originalHeldPassive: held, monthlyPassive: stats, counts: {
    strategy: oldResult.counts, scheduledMonthlyTargets: monthly.scheduledRebalances,
    monthlyBuyExecutions: monthly.trades.filter(t => t.side === 'buy').length,
    monthlySellExecutions: monthly.trades.filter(t => t.side === 'sell').length,
    monthlyExecutionsIncludingTerminal: monthly.trades.length, heldPassiveRoundTrips: 1},
    exposure: {strategy: strategyExposure, originalHeldPassive: heldExposure, monthlyPassive: M.exposure(monthly.rows.slice(1, -1).map(r => r.btcWeight))},
    monthlyFeeCurrency: monthly.feesCurrency, monthlySlippageCurrency: monthly.slippageCurrency,
    realizedStrategyToMonthlyVolatilityRatio: strategy.dailyNetVolatility / stats.dailyNetVolatility,
    descriptiveNetDifferencePct: strategy.netPct - stats.netPct, yearContributions,
    monthlyDailyMarks: monthly.rows, monthlyExecutions: monthly.trades};
}
function run() {
  const data = verify(), identity = P.objectHash(data.plan);
  if (fs.existsSync(path.join(DIR, 'results.json'))) {
    const old = P.verified(DIR, 'results.json'), completion = P.verified(DIR, 'completion.json');
    if (old.planHash !== identity || completion.planHash !== identity) throw Error('Completed identity changed');
    checkFiles(DIR, completion.files); console.log('Monthly audit results preserved; no rescoring'); return;
  }
  fs.writeFileSync(path.join(DIR, 'evaluation.attempt.json'), JSON.stringify({at: new Date().toISOString(), planHash: identity}), {flag: 'wx'});
  const computed = evaluate(data.plan, data.oldResult, data.cell, data.input);
  verify();
  const report = {at: new Date().toISOString(), planHash: identity, symbol: 'BTCUSDT', timeframe: '4h', market: 'spot',
    paperOnly: true, developmentOnly: true, reservedHoldoutConsumed: false, validationRead: false,
    independentValidation: false, strategyQualified: false, originalGatesUnchanged: true, automaticNextStage: false,
    from: FROM, toExclusive: P.END, targetFraction: data.plan.targetFraction,
    costs: {feePctPerSide: .1, slippageBpsPerSide: 2, actualAccountVerified: false}, ...computed,
    limitations: ['Monthly control was proposed after inspecting the drifted passive comparison; all history is reused development.',
      'Monthly after-cost weight target differs slightly from the old initial allocation-budget convention.',
      'Risk may differ despite reduced weight drift. Return difference alone is not timing alpha or strategy qualification.',
      'Exact weighting assumes modeled open fills; no real fills, execution capacity or independent validation established.',
      'Daily exposure samples omit intraday changes; daily-close drawdown is not conservative intrabar drawdown.',
      'Gross/fees-only attribute the same costed quantity path, not independently resized frictionless portfolios.']};
  P.writeOnce(DIR, 'results.json', report);
  const fmt = x => x.toFixed(3) + '%';
  const lines = ['# BTCUSDT 4h Monthly Passive Benchmark Audit', '',
    'Reused development: January 1, 2023 to October 6, 2025 exclusive. Target fixed from the original 2022 calibration.', '',
    '| Path | Gross | Fees Only | Net | Daily-Close DD | Daily Volatility |', '|---|---:|---:|---:|---:|---:|'];
  for (const [name, r] of [['Unchanged breakout', report.strategy], ['Original held BTC/cash', report.originalHeldPassive], ['Monthly BTC/cash', report.monthlyPassive]]) {
    lines.push(`| ${name} | ${fmt(r.grossPct)} | ${fmt(r.feesOnlyPct)} | ${fmt(r.netPct)} | ${fmt(r.dailyCloseDrawdownPct)} | ${fmt(r.dailyNetVolatility * 100)} |`);
  }
  lines.push('', `Monthly target ${fmt(report.targetFraction * 100)}. Executions including entry/terminal: ${report.counts.monthlyExecutionsIncludingTerminal}.`,
    'All actual rebalances charge assumed global Bybit spot fees 0.1%/side and modeled slippage 2 bps/side. Actual fees unverified.',
    'Full execution ledger, sampled exposure and year contributions are in results.json. No strategy qualifies through this descriptive audit.');
  fs.writeFileSync(path.join(DIR, 'results.md'), lines.join('\n'), {flag: 'wx'});
  P.writeOnce(DIR, 'completion.json', {at: new Date().toISOString(), planHash: identity,
    files: Object.fromEntries(['results.json', 'results.json.receipt.json', 'results.md', 'evaluation.attempt.json'].map(f => [f, P.hash(fs.readFileSync(path.join(DIR, f)))]))});
  console.log(JSON.stringify({phase: 'completed-descriptive-audit', targetFraction: report.targetFraction,
    strategy: report.strategy, monthlyPassive: report.monthlyPassive, counts: report.counts,
    exposure: report.exposure, realizedVolatilityRatio: report.realizedStrategyToMonthlyVolatilityRatio, strategyQualified: false}));
}
module.exports = {evaluate};
if (require.main === module) {
  try {
    if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 3 || !['prepare', 'run'].includes(process.argv[2])) throw Error('Use local-only prepare or run without extra arguments');
    disableNetwork(); fs.mkdirSync(DIR, {recursive: true});
    P.lock(DIR, () => process.argv[2] === 'prepare' ? prepare() : run());
  } catch (e) { console.error(e.stack); process.exitCode = 1; }
}
