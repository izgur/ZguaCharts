'use strict';
const fs = require('node:fs'), path = require('node:path');
const P = require('./btc_plan1_policy_v1'), M = require('./btc_breakout_benchmark_math_v1');
const {engineHash, disableNetwork} = require('./btc_plan1_v1');
const ROOT = path.resolve(__dirname, '..'), OLD = path.join(ROOT, 'reports/research-campaigns/btc-plan1-4h-v1');
const DIR = path.join(ROOT, 'reports/research-campaigns/btc-breakout-benchmark-audit-v1');
const INPUT = path.join(ROOT, 'reports/research-campaigns/btc-fixed-history-v1/4h/input.json');
const BOUNDARY = Date.parse('2023-01-01T00:00:00Z') / 1000;
const SOURCES = ['scripts/btc_breakout_benchmark_audit_v1.js', 'scripts/btc_breakout_benchmark_math_v1.js',
  'tests/btc_breakout_benchmark_audit_v1.js', 'docs/btc-breakout-benchmark-audit-v1.md',
  'scripts/btc_plan1_policy_v1.js', 'scripts/btc_plan1_v1.js', 'scripts/btc_plan1_rules_v1.js'];
const sourceHashes = () => Object.fromEntries(SOURCES.map(f => [f, P.hash(fs.readFileSync(path.join(ROOT, f)))]));
function inputs() {
  const parent = P.verified(OLD, 'plan.json'), completion = P.verified(OLD, 'completion.json');
  if (completion.planHash !== P.objectHash(parent) || parent.symbol !== 'BTCUSDT' || parent.timeframe !== '4h' ||
      parent.inputFile.replace(/\\/g, '/') !== path.relative(ROOT, INPUT).replace(/\\/g, '/') || parent.toExclusive !== P.END) throw Error('Parent scope mismatch');
  for (const [file, hash] of Object.entries(parent.sources)) if (P.hash(fs.readFileSync(path.join(ROOT, file))) !== hash) throw Error('Parent source changed');
  for (const [file, hash] of Object.entries(completion.files)) if (P.hash(fs.readFileSync(path.join(OLD, file))) !== hash) throw Error('Parent completion changed');
  const engine = path.join(OLD, 'engine');
  if (engineHash(engine) !== parent.engineHash) throw Error('Parent engine changed');
  const ledger = fs.readFileSync(path.join(OLD, 'trials.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  const matches = ledger.filter(r => r.spec === 'Btc4hPlan1BreakoutControlV1' && r.scenario === 'base' && r.role === 'full-development');
  if (matches.length !== 1 || !/^cell-[a-f0-9]{24}\.json$/.test(matches[0].file)) throw Error('Ambiguous breakout control');
  const row = matches[0], cell = P.verified(OLD, row.file);
  if (P.hash(fs.readFileSync(path.join(OLD, row.file))) !== row.resultHash || cell.identity !== row.identity ||
      cell.spec.id !== row.spec || cell.scenario !== 'base' || cell.from !== P.FROM || cell.to !== P.END) throw Error('Control identity mismatch');
  const raw = fs.readFileSync(INPUT);
  if (P.hash(raw) !== parent.inputHash) throw Error('Allowed input changed');
  const input = JSON.parse(raw); P.checkInput(input, require(path.join(engine, 'core/research/btcProtocol')));
  return {input, cell, pins: {parentPlanHash: P.objectHash(parent), parentCompletionHash: P.objectHash(completion),
    cellFile: row.file, cellHash: row.resultHash, inputHash: parent.inputHash}};
}
function prepare() {
  if (fs.existsSync(path.join(DIR, 'plan.json'))) { verify(); console.log('Benchmark audit registration preserved'); return; }
  const data = inputs(), admission = require('../tests/btc_breakout_benchmark_audit_v1').run();
  if (!admission.passed) throw Error('Audit fixture admission failed');
  const plan = {at: new Date().toISOString(), version: 'btc-breakout-benchmark-audit-v1', sources: sourceHashes(), pins: data.pins,
    symbol: 'BTCUSDT', timeframe: '4h', market: 'spot', paperOnly: true, developmentOnly: true,
    calibrationFrom: P.FROM, calibrationTo: BOUNDARY, evaluationFrom: BOUNDARY, evaluationTo: P.END,
    allocation: 'One fixed 2022 daily net strategy/BTC volatility ratio, capped at one; no rebalancing',
    feesPctPerSide: .1, slippagePctPerSide: .02, actualAccountFeesVerified: false,
    maximumReconstructionErrorCurrency: .02, promotionAllowed: false, independentValidation: false, admission};
  const snapshot = path.join(DIR, 'source-snapshot'); fs.mkdirSync(snapshot);
  for (const file of SOURCES) fs.copyFileSync(path.join(ROOT, file), path.join(snapshot, file.replace(/[\\/]/g, '_')), fs.constants.COPYFILE_EXCL);
  P.writeOnce(DIR, 'plan.json', plan);
  console.log('Benchmark audit registered before evaluation');
}
function verify() {
  const plan = P.verified(DIR, 'plan.json'), data = inputs();
  if (P.objectHash(plan.sources) !== P.objectHash(sourceHashes()) || P.objectHash(plan.pins) !== P.objectHash(data.pins) ||
      plan.evaluationFrom !== BOUNDARY || plan.evaluationTo !== P.END || !plan.admission.passed) throw Error('Audit pins changed');
  return {plan, ...data};
}
function evaluate(input, cell, plan) {
  const trades = cell.trades;
  let lastExit = P.FROM;
  for (const t of trades) {
    if (t.side !== 'long' || t.entryFillTime < lastExit || t.entrySignalTime < P.FROM || t.entryFillTime <= t.entrySignalTime ||
        t.exitFillTime < t.entryFillTime || t.exitFillTime >= P.END || t.takerFeePct !== .1 || t.slippageBps !== 2 ||
        ![t.size, t.entryFillPrice, t.grossPnl, t.feePaid, t.slippagePaid, t.netPnl].every(Number.isFinite) ||
        Math.abs(t.grossPnl - t.feePaid - t.slippagePaid - t.netPnl) > .001) throw Error('Unsafe saved trade');
    lastExit = t.exitFillTime;
  }
  const prices = new Map(input.signals.map(b => [b.time + 14400, b.close]));
  const mark = time => M.strategyMark(trades, time, prices.get(time), P.END);
  let maximumReconstructionError = 0;
  for (const point of cell.metrics.dailyEquity) {
    const time = point.day * M.DAY === P.END ? P.END : point.day * M.DAY + 72000;
    if (!prices.has(time)) throw Error('Saved daily mark alignment missing');
    maximumReconstructionError = Math.max(maximumReconstructionError, Math.abs(mark(time).net - point.equity));
  }
  if (maximumReconstructionError > plan.maximumReconstructionErrorCurrency ||
      Math.abs(mark(P.END).net - cell.metrics.endingCash) > plan.maximumReconstructionErrorCurrency) throw Error('Strategy mark reconstruction failed');
  const days = [];
  for (let time = P.FROM; time <= P.END; time += M.DAY) days.push(mark(time));
  const training = days.filter(d => d.time <= BOUNDARY), allocation = M.sizing(training, BOUNDARY);
  const evaluation = days.filter(d => d.time >= BOUNDARY), open = input.signals.find(b => b.time === BOUNDARY)?.open;
  const matched = M.passiveMarks(evaluation, open, allocation.fraction, .1, .02), full = M.passiveMarks(evaluation, open, 1, .1, .02);
  const strategy = M.performance(evaluation), passive = M.performance(matched.rows);
  const carryCount = trades.filter(t => t.entryFillTime < BOUNDARY && t.exitFillTime >= BOUNDARY).length;
  const entryCount = trades.filter(t => t.entryFillTime >= BOUNDARY).length;
  const closedCount = trades.filter(t => t.exitFillTime >= BOUNDARY).length;
  const yearContributions = [];
  for (let year = 2023; year <= 2025; year++) {
    const from = Date.UTC(year, 0, 1) / 1000, to = Math.min(P.END, Date.UTC(year + 1, 0, 1) / 1000);
    const a = evaluation.find(d => d.time === from), b = evaluation.find(d => d.time === to);
    const x = matched.rows.find(d => d.time === from), y = matched.rows.find(d => d.time === to);
    if (!a || !b || !x || !y) throw Error('Year boundary alignment missing');
    yearContributions.push({year, partialYear: to === P.END,
      strategy: {grossPct: (b.gross - a.gross) / evaluation[0].net * 100,
        feesOnlyPct: (b.feesOnly - a.feesOnly) / evaluation[0].net * 100, netPct: (b.net - a.net) / evaluation[0].net * 100},
      passive: {grossPct: (y.gross - x.gross) / 100, feesOnlyPct: (y.feesOnly - x.feesOnly) / 100, netPct: (y.net - x.net) / 100}});
  }
  return {maximumReconstructionError, allocation, counts: {enteredTrades: entryCount, closedTrades: closedCount,
    carriedPositionsAtEvaluationStart: carryCount, passiveRoundTrips: matched.roundTrips},
    strategy, trainingVolatilitySizedPassive: passive, unmatchedFullBtc: M.performance(full.rows),
    cash: {grossPct: 0, feesOnlyPct: 0, netPct: 0},
    descriptiveNetDifferencePct: strategy.netPct - passive.netPct,
    realizedDailyVolatilityRatio: strategy.dailyNetVolatility / passive.dailyNetVolatility,
    yearContributions, dailyMarks: {strategy: evaluation, passive: matched.rows},
    openingStrategyNetEquity: evaluation[0].net};
}
function run() {
  const {plan, input, cell} = verify(), identity = P.objectHash(plan), resultFile = path.join(DIR, 'results.json');
  if (fs.existsSync(resultFile)) {
    const old = P.verified(DIR, 'results.json'), completion = P.verified(DIR, 'completion.json');
    if (old.planHash !== identity || completion.planHash !== identity) throw Error('Completed audit identity mismatch');
    for (const [file, hash] of Object.entries(completion.files)) if (P.hash(fs.readFileSync(path.join(DIR, file))) !== hash) throw Error('Completed audit changed');
    console.log('Benchmark audit preserved; no rescoring'); return;
  }
  const attempt = path.join(DIR, 'evaluation.attempt.json');
  fs.writeFileSync(attempt, JSON.stringify({at: new Date().toISOString(), planHash: identity}), {flag: 'wx'});
  const computed = evaluate(input, cell, plan);
  const result = {at: new Date().toISOString(), planHash: identity, symbol: 'BTCUSDT', timeframe: '4h', market: 'spot',
    paperOnly: true, developmentOnly: true, reservedHoldoutConsumed: false, independentValidation: false,
    strategyQualified: false, originalGatesUnchanged: true, automaticNextStage: false,
    evaluationFrom: BOUNDARY, evaluationToExclusive: P.END,
    costs: {feePctPerSide: .1, slippageBpsPerSide: 2, accountVerified: false}, ...computed,
    limitations: ['Descriptive reused-history benchmark, not a revival of the rejected conditional rolling stage.',
      'Allocation uses only 2022 observations. Later passive weight and risk drift; do not call realized risks matched.',
      'Strategy is not restarted; normalization is reporting only. Passive starts flat and pays entry/terminal costs.',
      'Gross/fees-only are cost attributions on saved costed quantities. Daily-close drawdown is not intrabar drawdown.',
      'A return difference is not proof of timing alpha, statistical significance, tradability or independent validation.']};
  verify(); P.writeOnce(DIR, 'results.json', result);
  const fmt = x => x.toFixed(3) + '%';
  const lines = ['# BTCUSDT 4h Breakout Benchmark Audit', '',
    'Calibration: 2022 only. Comparison: January 2023 through October 6, 2025 exclusive; all reused development.', '',
    `Frozen initial BTC allocation: ${fmt(computed.allocation.fraction * 100)}; the rest stays in cash.`, '',
    '| Path | Gross | Fees Only | Net | Daily-Close DD |', '|---|---:|---:|---:|---:|'];
  for (const [name, metrics] of [['Unchanged breakout', computed.strategy], ['Calibration-volatility-sized BTC/cash', computed.trainingVolatilitySizedPassive], ['100% BTC (unmatched context)', computed.unmatchedFullBtc]]) {
    lines.push(`| ${name} | ${fmt(metrics.grossPct)} | ${fmt(metrics.feesOnlyPct)} | ${fmt(metrics.netPct)} | ${fmt(metrics.dailyCloseDrawdownPct)} |`);
  }
  lines.push('', `Strategy entries: ${computed.counts.enteredTrades}; exits: ${computed.counts.closedTrades}; carried positions: ${computed.counts.carriedPositionsAtEvaluationStart}. Passive round trips: ${computed.counts.passiveRoundTrips}.`,
    'Assumed global Bybit spot fee 0.1%/side; modeled slippage 2 bps/side. Actual fees unverified.',
    'Not a strategy qualification. Realized evaluation risks need not match; no attribution of all excess return to timing.',
    `Strategy/passive realized daily volatility ratio: ${computed.realizedDailyVolatilityRatio.toFixed(3)}.`,
    'Original rejected gates and reserved holdouts remain untouched.');
  fs.writeFileSync(path.join(DIR, 'results.md'), lines.join('\n'), {flag: 'wx'});
  P.writeOnce(DIR, 'completion.json', {at: new Date().toISOString(), planHash: identity,
    files: Object.fromEntries(['results.json', 'results.json.receipt.json', 'results.md', 'evaluation.attempt.json'].map(file => [file, P.hash(fs.readFileSync(path.join(DIR, file)))]))});
  console.log(JSON.stringify({phase: 'completed-descriptive-audit', allocation: computed.allocation,
    strategy: computed.strategy, passive: computed.trainingVolatilitySizedPassive, counts: computed.counts, strategyQualified: false}));
}
module.exports = {evaluate};
if (require.main === module) {
  try {
    if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 3 || !['prepare', 'run'].includes(process.argv[2])) throw Error('Use local-only prepare or run without extra arguments');
    disableNetwork(); fs.mkdirSync(DIR, {recursive: true});
    P.lock(DIR, () => process.argv[2] === 'prepare' ? prepare() : run());
  } catch (e) { console.error(e.stack); process.exitCode = 1; }
}
