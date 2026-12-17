'use strict';
const fs = require('node:fs'), path = require('node:path');
const P = require('./btc_plan1_policy_v1'), M = require('./btc_4h_trade_diagnostics_math_v1');
const {engineHash, disableNetwork} = require('./btc_plan1_v1');
const ROOT = path.resolve(__dirname, '..'), BASE = path.join(ROOT, 'reports/research-campaigns');
const OLD = path.join(BASE, 'btc-plan1-4h-v1'), DIR = path.join(BASE, 'btc-4h-trade-failure-audit-v1');
const SOURCE = ['scripts/audit_btc_4h_trade_failures_v1.js', 'scripts/btc_4h_trade_diagnostics_math_v1.js',
  'tests/btc_4h_trade_diagnostics_v1.js', 'docs/btc-4h-trade-failure-audit-v1.md'];
const IDS = ['Btc4hPlan1BreakoutControlV1', 'Btc4hPlan1Momentum28dV1'];
function pins() { return Object.fromEntries(SOURCE.map(n => [n, P.hash(fs.readFileSync(path.join(ROOT, n)))])); }
function load() {
  const plan = P.verified(OLD, 'plan.json'), completion = P.verified(OLD, 'completion.json'), results = P.verified(OLD, 'results.json');
  if (plan.symbol !== 'BTCUSDT' || plan.timeframe !== '4h' || plan.toExclusive !== P.END || completion.planHash !== P.objectHash(plan)) throw Error('Parent scope changed');
  for (const [file, hash] of Object.entries(plan.sources)) if (P.hash(fs.readFileSync(path.join(ROOT, file))) !== hash) throw Error('Parent source changed');
  for (const [file, hash] of Object.entries(completion.files)) if (P.hash(fs.readFileSync(path.join(OLD, file))) !== hash) throw Error('Parent completed output changed');
  const engine = path.join(OLD, 'engine'); if (engineHash(engine) !== plan.engineHash) throw Error('Parent engine changed');
  const inputFile = path.join(ROOT, 'reports/research-campaigns/btc-fixed-history-v1/4h/input.json');
  if (path.resolve(ROOT, plan.inputFile) !== inputFile) throw Error('Input path firewall');
  const raw = fs.readFileSync(inputFile); if (P.hash(raw) !== plan.inputHash) throw Error('Historical input changed');
  const input = JSON.parse(raw), protocol = require(path.join(engine, 'core/research/btcProtocol'));
  P.checkInput(input, protocol);
  const proofs = {parentPlanHash: P.objectHash(plan), parentResultsHash: P.objectHash(results), engineHash: plan.engineHash, inputHash: plan.inputHash, cells: {}};
  const ledger = fs.readFileSync(path.join(OLD, 'trials.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  const cells = IDS.map(id => {
    const row = ledger.find(r => r.spec === id && r.scenario === 'base' && r.role === 'full-development');
    if (!row) throw Error('Missing parent cell');
    const cell = P.verified(OLD, row.file);
    if (P.hash(fs.readFileSync(path.join(OLD, row.file))) !== row.resultHash || cell.spec.id !== id || cell.scenario !== 'base' ||
        cell.from !== P.FROM || cell.to !== P.END || cell.metrics.trades !== cell.trades.length) throw Error('Parent trade ledger mismatch');
    proofs.cells[row.file] = row.resultHash; return cell;
  });
  return {plan, input, cells, engine, proofs};
}
function analyze(cell, input, frame) {
  const bySignal = new Map(frame.map((r, i) => [r.time, i])), byExec = new Map(input.execution.map((r, i) => [r.time, i]));
  const audits = cell.trades.map(t => {
    if (t.entrySignalTime < P.FROM || t.entryTime >= P.END || t.exitTime >= P.END || t.entryTime < t.entrySignalTime) throw Error('Trade range firewall');
    const i = bySignal.get(t.entrySignalTime), a = byExec.get(t.entryTime), b = byExec.get(t.exitTime);
    const beforeExit = Number.isInteger(a) && Number.isInteger(b) ? input.execution.slice(a, b) : [];
    const exitBar = t.exitReason === 'End of data' && input.execution[b]
      ? {...input.execution[b], close: input.signals.at(-1).close} : input.execution[b];
    return M.inspect(t, frame[i], frame[i - 168], input.execution[a], exitBar, beforeExit);
  });
  const tagged = cell.trades.map((t, i) => ({...t, audit: audits[i]})), totals = M.economics(tagged);
  if (Math.max(Math.abs(totals.grossPctInitialCapital - cell.metrics.grossPct), Math.abs(totals.netPctInitialCapital - cell.metrics.netPct)) > 1e-6) throw Error('Saved metrics do not reconcile');
  const errors = M.groups(tagged.filter(t => t.audit.errors.length), t => t.audit.errors.join(','));
  const mfeRows = audits.filter(a => a.preExitMfeBps !== null), winners = tagged.filter(t => t.netPnl > 0);
  return {id: cell.spec.id, totals, annualExitAttribution: M.groups(tagged, t => new Date(t.exitTime * 1000).getUTCFullYear().toString()),
    causalEntryRegimes: M.groups(tagged, t => t.audit.regime), durationBuckets: M.groups(tagged, t => {
      const hours = (t.exitTime - t.entryTime) / 3600; return hours < 24 ? 'under-1d' : hours < 72 ? '1d-to-3d' : '3d-plus';
    }), exits: M.groups(tagged, t => t.audit.exitKind), winnerSensitivity: M.concentration(tagged),
    accountingAndAlignment: {passed: !errors.length, toleranceCurrency: .01, failures: errors},
    excursionCoverage: {count: mfeRows.length, reachedApproximate24Bps: mfeRows.filter(r => r.preExitHighReachedApproximateBaseCost).length,
      reachedApproximate48Bps: mfeRows.filter(r => r.preExitHighReachedApproximateDoubleCost).length,
      profitableNetCount: winners.length, note: 'Strictly pre-exit 5m highs/lows, excluding the exit bar. Highs are hindsight opportunities, not executable exits or attainable returns.'},
    staticStopAndTargetBothTouchedExitBar: audits.filter(a => a.staticStopAndTargetSameExitBar).length,
    terminalTimestampConventionCount: audits.filter(a => a.terminalTimestampConvention).length,
    economicScreen: {positiveObservedGross: totals.grossCurrency > 0, positiveObservedBaseNet: totals.netCurrency > 0,
      costsCurrency: totals.feesCurrency + totals.slippageCurrency, costsAsPctOfGross: totals.grossCurrency > 0 ? (totals.feesCurrency + totals.slippageCurrency) / totals.grossCurrency * 100 : null,
      grossNotionalHeadroomAbove24Bps: totals.turnoverWeightedGrossBps - 24, qualification: false},
    perTradeAudit: audits};
}
function markdown(report) {
  const fmt = x => x === null ? 'unavailable' : x.toFixed(3);
  const lines = ['# BTC 4h Trade Failure Audit', '', 'Reused Jan2022-Oct2025 development only; no new strategy backtests or independent validation.', '',
    'Spot: assumed Bybit fee 0.1%/side, slippage 2bps/side. Actual account fees unverified. Percentages use 10,000 initial capital.',
    'Gross/fees-only attribution retains the saved costed sizing path. No scaling, maker fills or leverage.', ''];
  for (const r of report.rows) {
    const t = r.totals;
    lines.push('## ' + r.id, '', `N=${t.count}; gross ${fmt(t.grossPctInitialCapital)}%; fees-only ${fmt(t.feesOnlyPctInitialCapital)}%; net ${fmt(t.netPctInitialCapital)}%.`,
      `Turnover-weighted gross / fees-only / net: ${fmt(t.turnoverWeightedGrossBps)} / ${fmt(t.turnoverWeightedFeesOnlyBps)} / ${fmt(t.turnoverWeightedNetBps)} bps.`,
      `Costs consume ${fmt(r.economicScreen.costsAsPctOfGross)}% of gross PnL. Mean holding time ${fmt(t.meanHoldHours)} hours.`, '',
      '| Exit Year | N | Gross % | Fees Only % | Net % |', '|---|---:|---:|---:|---:|');
    for (const y of r.annualExitAttribution) lines.push(`| ${y.key} | ${y.count} | ${fmt(y.grossPctInitialCapital)} | ${fmt(y.feesOnlyPctInitialCapital)} | ${fmt(y.netPctInitialCapital)} |`);
    lines.push('', '| Exit Type | N | Gross % | Fees Only % | Net % |', '|---|---:|---:|---:|---:|');
    for (const e of r.exits) lines.push(`| ${e.key} | ${e.count} | ${fmt(e.grossPctInitialCapital)} | ${fmt(e.feesOnlyPctInitialCapital)} | ${fmt(e.netPctInitialCapital)} |`);
    lines.push('', 'Accounting/alignment: ' + (r.accountingAndAlignment.passed ? 'passed' : 'ATTENTION: ' + JSON.stringify(r.accountingAndAlignment.failures)),
      `Terminal timestamp convention: ${r.terminalTimestampConventionCount} record(s) use last 4h bar timestamp with its closing price. Saved duration/excursion are truncated, not real-time fill claims.`,
      'Winner-removal net sensitivities: ' + r.winnerSensitivity.map(x => `${x.removedLargestWinners} removed: ${fmt(x.netPctAfterRemovingWins)}%`).join('; '),
      `Pre-exit highs reached 24bps for ${r.excursionCoverage.reachedApproximate24Bps}/${r.excursionCoverage.count} trades. This is NOT a fill or profitable-exit result.`, '');
  }
  lines.push('## Decision', '', report.decision.reason, '', ...report.nextActions.map(a => '- ' + a), '',
    'No stop/target threshold was tuned; no new candidate, observer, paper promotion or reserved holdout was created or accessed.',
    'Regimes use completed entry-signal information only. Year/duration/exit groups are descriptive attribution, not selectable trading filters.',
    'Initial stops may carry the engine label ATR trailing stop while inactive. Labels are separated here without modifying saved trades.',
    'Excursions exclude the terminal 5m candle; intra-candle ordering and actual fills remain unknown. Winner removal is not a resized backtest.');
  return lines.join('\n');
}
function main() {
  if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 2) throw Error('Requires local-only mode and no arguments');
  disableNetwork(); const tests = require('../tests/btc_4h_trade_diagnostics_v1').run(), sources = pins();
  const parent = load(); fs.mkdirSync(DIR, {recursive: true});
  P.lock(DIR, () => {
    const registration = {version: 'btc-4h-trade-failure-audit-v1', symbol: 'BTCUSDT', timeframe: '4h', market: 'spot', paperOnly: true,
      developmentOnly: true, sources, proofs: parent.proofs, from: P.FROM, toExclusive: P.END,
      definitions: {regime: 'closed entry-signal close versus EMA200 and close168 bars earlier', year: 'exit UTC year',
        durationsHours: [24, 72], excursion: 'entry-inclusive to exit-exclusive 5m bars', winnerCounts: [1, 5, 10],
        errors: 'saved currency cost identity <=0.00012, reconstructed rounded size/price/cost <=0.01 currency'},
      hypothesisSelection: 'No new candidate from losing exit buckets or hindsight excursions alone. No causal counterfactual or uncertainty-gate pass is established by this diagnostic.',
      maximumNewCandidateBacktests: 0, reservedHoldoutConsumed: false};
    if (fs.existsSync(path.join(DIR, 'completion.json'))) {
      const old = P.verified(DIR, 'registration.json'), done = P.verified(DIR, 'completion.json');
      if (P.objectHash(old) !== P.objectHash(registration)) throw Error('Registered source/input changed');
      for (const [n, hash] of Object.entries(done.files)) if (P.hash(fs.readFileSync(path.join(DIR, n))) !== hash) throw Error('Completed audit changed');
      console.log(JSON.stringify({phase: 'preserved', directory: DIR})); return;
    }
    if (fs.existsSync(path.join(DIR, 'started.json'))) throw Error('Interrupted audit requires review');
    P.writeOnce(DIR, 'registration.json', registration);
    fs.writeFileSync(path.join(DIR, 'started.json'), JSON.stringify({at: new Date().toISOString(), registrationHash: P.objectHash(registration)}), {flag: 'wx'});
    const rules = require(path.join(parent.engine, 'core/strategies/btc15m')), params = rules.candidates().find(c => c.id === IDS[0]).params;
    const frame = require(path.join(parent.engine, 'core/indicators')).buildIndicatorFrame(parent.input.signals, {...params,
      emaReclaim: params.emaFast || 20, emaTrendFast: params.emaSlow || 50,
      emaSlow: params.emaTrend || params.emaTrendLength, atrPeriod: 14, adxPeriod: 14});
    const rows = parent.cells.map(c => analyze(c, parent.input, frame));
    const report = {at: new Date().toISOString(), symbol: 'BTCUSDT', market: 'spot', timeframe: '4h', paperOnly: true,
      developmentOnly: true, reservedHoldoutConsumed: false, validationRead: false, strategyQualified: false,
      registrationHash: P.objectHash(registration), tests, rows,
      decision: {newCandidateTriggered: false, reason: rows.some(r => !r.accountingAndAlignment.passed)
        ? 'Accounting/alignment audit needs review before any new strategy test. No candidate launched.'
        : 'Existing gross/net economics and descriptive exit/regime buckets do not establish a causal beneficial rule change. Both original uncertainty gates remain failed; no arbitrary stop/target variation is justified. No new candidate launched.'},
      nextActions: ['Preserve failed Plan1 and single-episode decisions; do not reopen their conditional stages.',
        'Use all year/regime/cost results as development diagnostics only, never independent validation.',
        'A future candidate requires one explicitly justified mechanism, preregistered unchanged costs/gates, an unchanged control, and genuinely new evidence; no automatic expansion.',
        'Keep prospective studies sealed. Original assessment not before Dec15; event assessment not before Dec30 23UTC. Existing collection authorization ends Dec30 23UTC.',
        'Any additional future collection/evaluation window requires separate authorization; no profitability or deadline promise.']};
    P.writeOnce(DIR, 'results.json', report); fs.writeFileSync(path.join(DIR, 'results.md'), markdown(report), {flag: 'wx'});
    P.writeOnce(DIR, 'completion.json', {registrationHash: P.objectHash(registration), files: Object.fromEntries(['registration.json', 'results.json', 'results.md'].map(n => [n, P.hash(fs.readFileSync(path.join(DIR, n)))]))});
    console.log(JSON.stringify({phase: 'completed', directory: DIR, rows: rows.map(r => ({id: r.id, totals: r.totals, accounting: r.accountingAndAlignment})), decision: report.decision}));
  });
}
module.exports = {analyze, markdown};
if (require.main === module) { try { main(); } catch (e) {console.error(e.stack); process.exitCode = 1;} }
