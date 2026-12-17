'use strict';
// Saved DEVELOPMENT attribution only. No engine execution, signals or parameter search.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const P = require('./btc_plan1_policy_v1');
const {engineHash, disableNetwork} = require('./btc_plan1_v1');
const ROOT = path.resolve(__dirname, '..'), BASE = path.join(ROOT, 'reports/research-campaigns');
const DIR = path.join(BASE, 'btc-4h-evidence-review-v1-20261128');
function totals(trades) {
  let gross = 0, fees = 0, slippage = 0, net = 0;
  for (const t of trades) {
    if (![t.grossPnl, t.feePaid, t.slippagePaid, t.netPnl].every(Number.isFinite) || t.feePaid < 0 || t.slippagePaid < 0 ||
        Math.abs(t.grossPnl - t.feePaid - t.slippagePaid - t.netPnl) > .001) throw Error('Saved trade accounting mismatch');
    gross += t.grossPnl; fees += t.feePaid; slippage += t.slippagePaid; net += t.netPnl;
  }
  return {count: trades.length, grossPct: trades.length ? gross / 100 : null,
    feesOnlyPct: trades.length ? (gross - fees) / 100 : null, netPct: trades.length ? net / 100 : null,
    feesPct: trades.length ? fees / 100 : null, slippagePct: trades.length ? slippage / 100 : null};
}
function entryMap(trades) {
  const m = new Map(); let previousExit = P.FROM;
  for (const t of trades) {
    if (t.side !== 'long' || ![t.entrySignalTime, t.entryFillTime, t.exitFillTime].every(Number.isInteger) ||
        t.entrySignalTime < P.FROM || t.entrySignalTime % 14400 || t.entryFillTime < t.entrySignalTime + 14400 ||
        t.entryFillTime % 300 || t.exitFillTime % 300 || t.exitFillTime < t.entryFillTime ||
        t.entryFillTime < previousExit || t.exitFillTime >= P.END) throw Error('Trade chronology/scope mismatch');
    previousExit = t.exitFillTime;
    const key = t.entrySignalTime + ':' + t.entryFillTime;
    if (m.has(key)) throw Error('Duplicate entry');
    m.set(key, t);
  }
  return m;
}
function compare(control, candidate) {
  const a = entryMap(control), b = entryMap(candidate);
  const commonA = [], commonB = [], onlyA = [], onlyB = [];
  for (const [k, t] of a) (b.has(k) ? commonA : onlyA).push(t);
  for (const [k, t] of b) (a.has(k) ? commonB : onlyB).push(t);
  const ca = totals(commonA), cb = totals(commonB), oa = totals(onlyA), ob = totals(onlyB);
  const zero = x => x === null ? 0 : x;
  const decomposition = {};
  for (const k of ['grossPct', 'feesOnlyPct', 'netPct']) {
    const whole = zero(totals(candidate)[k]) - zero(totals(control)[k]);
    const parts = zero(cb[k]) - zero(ca[k]) + zero(ob[k]) - zero(oa[k]);
    assert.ok(Math.abs(whole - parts) < 1e-8, 'Entry-path attribution does not reconcile');
    decomposition[k] = {wholeDifferencePp: whole, commonPathDifferencePp: zero(cb[k]) - zero(ca[k]),
      candidateOnlyPp: zero(ob[k]), controlOnlySubtractedPp: -zero(oa[k])};
  }
  return {commonControl: ca, commonCandidate: cb, controlOnly: oa, candidateOnly: ob, decomposition,
    note: 'Matched signal AND fill time. Common entries may have different exits/sizes. This is saved-path attribution, not causal filter benefit or independent samples.'};
}
function sensitivity(trades) {
  const wins = [...trades].filter(t => t.netPnl > 0).sort((a, b) => b.netPnl - a.netPnl);
  return [1, 5, 10].map(n => {
    const removed = new Set(wins.slice(0, n));
    return {removedWinners: removed.size, ...totals(trades.filter(t => !removed.has(t)))};
  });
}
function main() {
  if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 2) throw Error('Local-only; no arguments');
  disableNetwork();
  const inputs = {};
  const raw = (dir, file) => { const bytes = fs.readFileSync(path.join(dir, file));
    inputs[path.relative(ROOT, path.join(dir, file))] = P.hash(bytes); return bytes; };
  const verified = (dir, file) => { const value = P.verified(dir, file); raw(dir, file); raw(dir, file + '.receipt.json'); return value; };
  function completed(name) {
    const d = path.join(BASE, name), plan = verified(d, 'plan.json'), done = verified(d, 'completion.json');
    assert.equal(done.planHash, P.objectHash(plan));
    assert.equal(plan.symbol, 'BTCUSDT'); assert.equal(plan.timeframe, '4h'); assert.equal(plan.market, 'spot');
    assert.equal(plan.from, P.FROM); assert.equal(plan.toExclusive, P.END);
    for (const [n, h] of Object.entries(plan.sources)) assert.equal(P.hash(fs.readFileSync(path.join(ROOT, n))), h, n);
    assert.equal(engineHash(path.join(d, 'engine')), plan.engineHash);
    for (const [n, h] of Object.entries(done.files || {})) assert.equal(P.hash(raw(d, n)), h, n);
    const results = verified(d, name === 'btc-4h-research-pilot-v1' ? 'pilot-results.json' : 'results.json');
    if (done.resultHash) { assert.equal(done.resultHash, inputs[path.relative(ROOT, path.join(d, 'pilot-results.json'))]);
      assert.equal(done.ledgerHash, P.hash(raw(d, 'trials.jsonl'))); }
    return {d, plan, results};
  }
  const parent = completed('btc-plan1-4h-v1'), pilot = completed('btc-4h-research-pilot-v1');
  assert.equal(pilot.plan.parentPlanHash, P.objectHash(parent.plan));
  const history = path.join(BASE, 'btc-fixed-history-v1/4h/input.json');
  assert.equal(path.resolve(ROOT, parent.plan.inputFile), history);
  assert.equal(P.hash(fs.readFileSync(history)), parent.plan.inputHash);
  assert.equal(pilot.plan.inputHash, parent.plan.inputHash);
  inputs[path.relative(ROOT, history)] = parent.plan.inputHash;
  const ledger = raw(pilot.d, 'trials.jsonl').toString().trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(ledger.length, 28); assert.equal(new Set(ledger.map(r => r.identity)).size, 28);
  assert.equal(pilot.results.completedSessions, 5); assert.equal(pilot.results.manualDevelopmentReviewCandidates.length, 0);
  const cells = ledger.map(row => {
    assert.match(row.file, /^cell-[a-f0-9]{24}\.json$/);
    const c = verified(pilot.d, row.file);
    assert.equal(P.hash(raw(pilot.d, row.file)), row.resultHash); assert.equal(c.identity, row.identity);
    assert.equal(c.spec, row.spec); assert.equal(c.scenario, row.scenario); assert.equal(c.from, P.FROM); assert.equal(c.to, P.END);
    entryMap(c.trades); const v = totals(c.trades); assert.equal(v.count, c.metrics.trades);
    for (const k of ['grossPct', 'feesOnlyPct', 'netPct']) assert.ok(Math.abs(v[k] - c.metrics[k]) < 1e-8);
    return c;
  });
  const cell = (id, scenario) => { const matches = cells.filter(c => c.spec === id && c.scenario === scenario);
    assert.equal(matches.length, 1); return matches[0]; };
  // Link to the pre-existing, candle-level coverage/accounting audit instead of rerunning its work.
  const auditDir = path.join(BASE, 'btc-4h-trade-failure-audit-v1');
  const auditDone = verified(auditDir, 'completion.json');
  const auditRegistration = verified(auditDir, 'registration.json');
  assert.equal(auditDone.registrationHash, P.objectHash(auditRegistration));
  assert.equal(auditRegistration.proofs.parentPlanHash, P.objectHash(parent.plan));
  assert.equal(auditRegistration.proofs.inputHash, parent.plan.inputHash);
  for (const [n, h] of Object.entries(auditRegistration.sources)) assert.equal(P.hash(fs.readFileSync(path.join(ROOT, n))), h);
  for (const [n, h] of Object.entries(auditDone.files)) assert.equal(P.hash(raw(auditDir, n)), h);
  const audit = verified(auditDir, 'results.json');
  assert.equal(audit.registrationHash, P.objectHash(auditRegistration));
  for (const r of audit.rows) assert.equal(r.accountingAndAlignment.passed, true);
  const parentLedger = raw(parent.d, 'trials.jsonl').toString().trim().split(/\r?\n/).map(JSON.parse);
  for (const id of new Set(pilot.plan.queue.map(s => s.control))) for (const s of P.SCENARIOS) {
    const rows = parentLedger.filter(r => r.spec === id && r.scenario === s.id && r.role === 'full-development');
    assert.equal(rows.length, 1); assert.match(rows[0].file, /^cell-[a-f0-9]{24}\.json$/);
    const original = verified(parent.d, rows[0].file), current = cell(id, s.id);
    assert.equal(P.hash(raw(parent.d, rows[0].file)), rows[0].resultHash);
    assert.deepEqual(current.trades, original.trades); assert.deepEqual(current.metrics, original.metrics);
  }
  const aligned = completed('btc-4h-aligned-exit-v1');
  for (const n of ['docs/btc-benchmark-sequence-conclusion-20261121.md', 'docs/btc-plan1-economics-v1.md']) raw(ROOT, n);
  const rows = [...new Set(cells.map(c => c.spec))].map(id => {
    const base = cell(id, 'base'), trades = base.trades;
    return {id, scenarios: P.SCENARIOS.map(s => ({scenario: s.id, ...totals(cell(id, s.id).trades)})),
      winnerRemoval: sensitivity(trades), byExitYear: [...new Set(trades.map(t => new Date(t.exitFillTime * 1000).getUTCFullYear()))].sort().map(year =>
        ({year, ...totals(trades.filter(t => new Date(t.exitFillTime * 1000).getUTCFullYear() === year))})),
      matchedControl: pilot.plan.queue.find(s => s.id === id) ? compare(cell(pilot.plan.queue.find(s => s.id === id).control, 'base').trades, trades) : null};
  });
  const sources = Object.fromEntries(['scripts/report_btc_4h_evidence_review_v1.js', 'tests/btc_4h_evidence_review_v1.js'].map(n => [n, P.hash(fs.readFileSync(path.join(ROOT, n)))]));
  const identity = {version: 'btc-4h-evidence-review-v1', sources, inputs};
  fs.mkdirSync(DIR, {recursive: true});
  P.lock(DIR, () => {
    if (fs.existsSync(path.join(DIR, 'completion.json'))) {
      const done = P.verified(DIR, 'completion.json'); assert.equal(done.identityHash, P.objectHash(identity));
      for (const [n, h] of Object.entries(done.files)) assert.equal(P.hash(fs.readFileSync(path.join(DIR, n))), h);
      console.log('Verified and preserved completed evidence review'); return;
    }
    if (fs.existsSync(path.join(DIR, 'registration.json'))) throw Error('Interrupted report requires audit; do not reset');
    P.writeOnce(DIR, 'registration.json', identity);
    const report = {at: new Date().toISOString(), identityHash: P.objectHash(identity), symbol: 'BTCUSDT', timeframe: '4h', market: 'spot',
      from: P.FROM, toExclusive: P.END, paperOnly: true, developmentOnly: true, validationRead: false,
      newMarketEvaluations: 0, strategyQualified: false, assumptions: {initialCapital: 10000, spotFeePctPerSide: .1, slippageBpsPerSide: 2, actualAccountFeesVerified: false},
      rows, priorTradeAudit: audit.rows.map(r => ({id: r.id, totals: r.totals, exits: r.exits, accountingAndAlignment: r.accountingAndAlignment, economicScreen: r.economicScreen})),
      alignedExitDecision: aligned.results.decision,
      decision: {newExperimentLaunched: false, reason: 'All pilot gates failed. Existing exit, exposure and timing experiments already address the proposed mechanisms. Descriptive trade-path changes do not justify another adaptive filter or exit grid.'},
      nextActions: ['Keep completed failures and source pins unchanged; no new observer or risk increase.',
        'Original prospective validation is not assessable before December15 UTC; event validation only after December30 23UTC.',
        'Maintain collection continuity through the existing authorization only.',
        'A new mechanism needs a separately registered bounded test and genuinely independent confirmation; existing validation cannot be repurposed.'],
      limitations: ['Reused, adaptively inspected development; no independent validation or lifetime multiplicity correction.',
        'Gross and fees-only keep the saved costed sizing path; all percentages are total initial-capital contributions, not annualized.',
        'Winner removal keeps saved sizes and is not an investable counterfactual; year/exit groups are hindsight attribution, not filters.',
        'Entry matching does not isolate causation; changing entries changes later availability, sizing and exits.',
        'Exposure and timing findings are linked from existing audits; they do not establish predictive alpha.']};
    P.writeOnce(DIR, 'results.json', report);
    const f = x => x === null ? 'N/A' : x.toFixed(3);
    const lines = ['# BTCUSDT 4h evidence review - 2026-11-28', '',
      'Previously inspected Jan2022-Oct6 2025 spot DEVELOPMENT only. No new backtests, validation, candidate changes or live trading.', '',
      '| Saved rule | N | Gross % | Fees only % | Net % |', '|---|---:|---:|---:|---:|'];
    for (const r of rows) { const b = r.scenarios[0]; lines.push(`| ${r.id} | ${b.count} | ${f(b.grossPct)} | ${f(b.feesOnlyPct)} | ${f(b.netPct)} |`); }
    lines.push('', 'Assumed global Bybit spot fee0.1%/side; net additionally deducts2bps/side modeled slippage. Account fees unverified. Initial capital10,000; total-period returns, not annualized.', '',
      '## Entry-path attribution', '', '| Candidate | Common entries | Control only | Candidate only | Net change pp |', '|---|---:|---:|---:|---:|');
    for (const r of rows.filter(r => r.matchedControl)) { const m = r.matchedControl;
      lines.push(`| ${r.id} | ${m.commonCandidate.count} | ${m.controlOnly.count} | ${m.candidateOnly.count} | ${f(m.decomposition.netPct.wholeDifferencePp)} |`); }
    lines.push('', 'Counts match signal AND fill time. These are overlapping saved paths, not independent cohorts or causal filter effects. Full gross/fees/net cohorts, yearly attribution, all four costs/delay scenarios and winner sensitivities are in results.json.', '',
      '## Conclusion', '', report.decision.reason, '',
      'The prior breakout audit found stop losses and costs offset large target winners; dropping losing exit buckets is not an exit backtest. The aligned momentum-exit test already failed, including doubled costs. Exposure/timing audits leave timing plausible but unconfirmed.', '',
      ...report.nextActions.map(s => '- ' + s), '', ...report.limitations.map(s => '- ' + s));
    fs.writeFileSync(path.join(DIR, 'results.md'), lines.join('\n'), {flag: 'wx'});
    P.writeOnce(DIR, 'completion.json', {identityHash: P.objectHash(identity), files: Object.fromEntries(['registration.json', 'registration.json.receipt.json', 'results.json', 'results.json.receipt.json', 'results.md'].map(n => [n, P.hash(fs.readFileSync(path.join(DIR, n)))]))});
    console.log(JSON.stringify({directory: DIR, newMarketEvaluations: 0, decision: report.decision, entryPaths: rows.filter(r => r.matchedControl).map(r => ({id: r.id, ...r.matchedControl}))}));
  });
}
module.exports = {totals, compare, sensitivity, entryMap};
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
