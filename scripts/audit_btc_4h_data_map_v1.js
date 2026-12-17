'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const P = require('./btc_plan1_policy_v1'), {engineHash, disableNetwork} = require('./btc_plan1_v1');
const ROOT = path.resolve(__dirname, '..'), BASE = path.join(ROOT, 'reports/research-campaigns');
const DIR = path.join(BASE, 'btc-4h-data-map-v1-20261128');
function classify(from, to) {
  if (![from, to].every(Number.isInteger) || to <= from) throw Error('Invalid interval');
  if (from < P.FROM || to > P.END) return 'denied-not-approved-scoring-history';
  return 'reused-development-only';
}
function main() {
  if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 2) throw Error('Local-only, no arguments');
  disableNetwork();
  const old = path.join(BASE, 'btc-plan1-4h-v1'), plan = P.verified(old, 'plan.json'), done = P.verified(old, 'completion.json');
  assert.equal(done.planHash, P.objectHash(plan));
  for (const [n, h] of Object.entries(plan.sources)) assert.equal(P.hash(fs.readFileSync(path.join(ROOT, n))), h);
  for (const [n, h] of Object.entries(done.files)) assert.equal(P.hash(fs.readFileSync(path.join(old, n))), h);
  const engine = path.join(old, 'engine'); assert.equal(engineHash(engine), plan.engineHash);
  const inputPath = path.join(BASE, 'btc-fixed-history-v1/4h/input.json');
  assert.equal(path.resolve(ROOT, plan.inputFile), inputPath);
  const bytes = fs.readFileSync(inputPath); assert.equal(P.hash(bytes), plan.inputHash);
  const input = JSON.parse(bytes); P.checkInput(input, require(path.join(engine, 'core/research/btcProtocol')));
  const ledger = fs.readFileSync(path.join(old, 'trials.jsonl'), 'utf8').trim().split(/\r?\n/).map(JSON.parse);
  const baselineIds = ['Btc4hPlan1BreakoutControlV1', 'Btc4hPlan1Momentum28dV1'];
  const baselines = baselineIds.map(id => ({id, scenarios: P.SCENARIOS.map(s => {
    const matches = ledger.filter(r => r.spec === id && r.scenario === s.id && r.role === 'full-development');
    assert.equal(matches.length, 1); const r = matches[0]; assert.match(r.file, /^cell-[a-f0-9]{24}\.json$/);
    const c = P.verified(old, r.file); assert.equal(P.hash(fs.readFileSync(path.join(old, r.file))), r.resultHash);
    assert.equal(c.spec.id, id); assert.equal(c.from, P.FROM); assert.equal(c.to, P.END);
    const sum = k => c.trades.reduce((n, t) => n + t[k], 0);
    assert.equal(c.metrics.trades, c.trades.length);
    for (const [k, n] of [['grossPct', sum('grossPnl') / 100], ['feesOnlyPct', (sum('grossPnl') - sum('feePaid')) / 100], ['netPct', sum('netPnl') / 100]]) assert.ok(Math.abs(c.metrics[k] - n) < 1e-8);
    return {scenario: s.id, ...c.metrics, pnl: undefined, dailyEquity: undefined, resultHash: r.resultHash};
  })}));
  const metadata = ['docs/btc-fixed-history-study.md', 'docs/btc-plan1-4h-v1.md', 'docs/btc-history-recovery-20261023.md',
    'docs/btc-research-protocol.md', 'docs/btc-continuous-research-plan-20261119.md'];
  const studies = [['btc-prospective-flow-v1', require('./btc_prospective_flow_v1')], ['btc-event-flow-prospective-v1', require('./btc_event_flow_protocol_v1')]].map(([id, runner]) => {
    const p = JSON.parse(fs.readFileSync(path.join(runner.DIR, 'plan.json'))); runner.verify(p);
    return {id, planHash: P.objectHash(p), developmentStart: p.developmentStart, developmentEnd: p.developmentEnd,
      validationStart: p.validationStart, validationEnd: p.validationEnd, disposition: 'reserved-for-original-protocol-only-no-outcomes-read'};
  });
  const evidenceDir = path.join(BASE, 'btc-4h-evidence-review-v1-20261128'), evidence = P.verified(evidenceDir, 'results.json');
  assert.equal(evidence.validationRead, false);
  const sources = Object.fromEntries(['scripts/audit_btc_4h_data_map_v1.js', 'tests/btc_4h_data_map_v1.js', ...metadata].map(n => [n, P.hash(fs.readFileSync(path.join(ROOT, n)))]));
  const identity = {sources, parentPlanHash: P.objectHash(plan), inputHash: plan.inputHash, evidenceHash: P.objectHash(evidence), studies};
  fs.mkdirSync(DIR, {recursive: true});
  P.lock(DIR, () => {
    if (fs.existsSync(path.join(DIR, 'completion.json'))) {
      const d = P.verified(DIR, 'completion.json'); assert.equal(d.identityHash, P.objectHash(identity));
      for (const [n, h] of Object.entries(d.files)) assert.equal(P.hash(fs.readFileSync(path.join(DIR, n))), h);
      console.log('Data map and baselines verified/preserved'); return;
    }
    if (fs.existsSync(path.join(DIR, 'registration.json'))) throw Error('Interrupted audit requires review');
    P.writeOnce(DIR, 'registration.json', identity);
    const report = {at: new Date().toISOString(), symbol: 'BTCUSDT', timeframe: '4h', market: 'spot', paperOnly: true,
      identityHash: P.objectHash(identity), validationRead: false, reservedOutcomesRead: false, newMarketEvaluations: 0,
      approvedScoringInterval: {from: P.FROM, toExclusive: P.END, disposition: classify(P.FROM, P.END)},
      coverage: {signalSeconds: 14400, executionSeconds: 300, signalBars: input.signals.length, executionBars: input.execution.length,
        firstExecution: input.execution[0].time, lastExecutionExclusive: input.execution.at(-1).time + 300,
        signalBarsScored: input.signals.filter(b => b.time >= P.FROM).length, warmupSignalBars: input.signals.filter(b => b.time < P.FROM).length,
        continuityAndAggregationVerified: true, nativeVenueAgreement: 'Inherited receipt/provenance only; not redownloaded',
        recovery: 'Documented same-venue one-minute recovery for missing April2022 five-minute bars; no synthetic fills.'},
      availableUntouchedConfirmationIntervals: [],
      unknownHistoryDisposition: 'Not proven unused or authorized. No broad cache scan, old combined dataset, reserved outcomes or network downloads.',
      conservativeExclusions: [{before: P.FROM, reason: 'Warmup-only within approved input; older history unverified'},
        {fromInclusive: P.END, reason: 'All later candle data denied for new discovery, conservatively protecting historical validation/final and prospective reservations'}],
      reservedStudies: studies, baselines, evidenceReview: path.relative(ROOT, path.join(evidenceDir, 'results.json')),
      selectionHistory: {allScoredHistoryPreviouslyInspected: true, cumulativeLifetimeTrialCountKnown: false,
        note: 'No chronological subdivision of these years may be relabeled independent validation. File inventories cannot prove lack of earlier inspection.'},
      nextExperiment: {id: 'Btc4hBreakoutNoTimeCapV1', control: baselineIds[0],
        rationale: 'Test whether the fixed48-bar time liquidation prematurely truncates an otherwise protected breakout. A positive time-exit bucket does not establish the benefit of keeping or removing the rule.',
        change: 'Remove only mandatory48-bar time exit; retain all entry, channel exit, stop, target, trail, breakeven, cooldown, sizing and cost rules.',
        maximumNewCandidates: 1, maximumMarketCells: 8, independentValidationAvailableNow: false},
      futureConfirmation: 'A development survivor needs separately registered genuinely future confirmation, outside all existing reservations and within separately authorized dates. No new observer, extension or validation repurposing is implied.'};
    P.writeOnce(DIR, 'results.json', report);
    const lines = ['# BTCUSDT 4h data map and verified baselines - 2026-11-28', '',
      'Scoring allowlist: January1 2022 inclusive to October6 2025 exclusive UTC. This entire period is previously inspected DEVELOPMENT.',
      `Coverage: ${report.coverage.executionBars} contiguous5m execution bars; ${report.coverage.signalBars} matching4h bars, including ${report.coverage.warmupSignalBars} warmup bars.`,
      'No available untouched confirmation interval has been established. This is not proof that no unused data exists elsewhere.',
      'All candles at/after October6 2025 are conservatively denied to new discovery. No reserved outcomes or combined original dataset opened.', '',
      '| Baseline | Scenario | N | Gross % | Fees only % | Net % | DD % |', '|---|---|---:|---:|---:|---:|---:|'];
    for (const b of baselines) for (const s of b.scenarios) lines.push(`| ${b.id} | ${s.scenario} | ${s.trades} | ${s.grossPct.toFixed(3)} | ${s.feesOnlyPct.toFixed(3)} | ${s.netPct.toFixed(3)} | ${s.drawdownPct.toFixed(3)} |`);
    lines.push('', 'Total initial-capital returns, not annualized. Spot assumed fee0.1%/side; net additionally includes2bps/side slippage. Double-cost doubles both; EU fee0.25%/side. Delay adds one4h bar. Actual account fees unverified.', '',
      'Risk: initial stop-risk0.25%, one long spot position, cash cap100%, notional cap10,000, no leverage. Initial capital10,000. Gross/fees-only retain saved costed sizes.', '',
      'One new bounded question: remove only the breakout48-bar time exit. Eight cells maximum including exact unchanged controls, no grid or automatic future stage. No positive result becomes independent validation.', '', report.futureConfirmation);
    fs.writeFileSync(path.join(DIR, 'results.md'), lines.join('\n'), {flag: 'wx'});
    P.writeOnce(DIR, 'completion.json', {identityHash: P.objectHash(identity), files: Object.fromEntries(['registration.json', 'results.json', 'results.md'].map(n => [n, P.hash(fs.readFileSync(path.join(DIR, n)))]))});
    console.log(JSON.stringify({directory: DIR, coverage: report.coverage, unusedConfirmationIntervalsEstablished: 0, newMarketEvaluations: 0}));
  });
}
module.exports = {classify};
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
