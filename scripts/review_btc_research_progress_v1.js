const fs = require('fs'), path = require('path'), crypto = require('crypto');
const prospective = require('./btc_prospective_flow_v1');
const ROOT = path.resolve(__dirname, '..'), BASE = path.join(ROOT, 'reports/research-campaigns');
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const read = f => JSON.parse(fs.readFileSync(f));
function checked(file) {
  const value = read(file);
  if (hash(value) !== read(file + '.receipt.json').hash) throw Error('Receipt mismatch: ' + file);
  return value;
}
function feasibility(report, plan) {
  const elapsedDays = (report.bounds.end - report.bounds.start) / 86400000;
  if (!(elapsedDays > 0) || report.stage !== 'development' || report.bounds.start !== plan.developmentStart || report.bounds.end > plan.developmentEnd) throw Error('Development bounds required');
  const remainingDays = Math.max(0, (plan.developmentEnd - report.bounds.end) / 86400000);
  return report.results.map(r => {
    const rate = r.filtered.count / elapsedDays, required = Math.max(0, plan.gates.developmentEpisodes - r.filtered.count);
    return { name: r.name, intendedTimeframe: r.intendedTimeframe, episodes: r.filtered.count, episodeDays: r.filtered.days,
      grossBps: r.filtered.grossBps, assumedBybitFeesOnlyBps: r.filtered.bybitFeesOnlyBps, modeledNetBps: r.filtered.netBps,
      doubleCostNetBps: r.filtered.doubleCostNetBps, elapsedCalendarDays: elapsedDays, remainingCalendarDays: remainingDays,
      episodesStillRequired: required, observedEpisodesPerCalendarDay: rate,
      requiredEpisodesPerRemainingCalendarDay: remainingDays ? required / remainingDays : null,
      samePaceTotalIllustration: r.filtered.count + rate * remainingDays,
      sampleFeasibility: r.filtered.count >= plan.gates.developmentEpisodes && r.filtered.days >= plan.gates.developmentDays ? 'current_count_and_day_gates_met_only' : 'current_samples_insufficient',
      savedGateFailures: r.failures,
      caveat: 'Crude constant-pace illustration, not a forecast. Missing evidence, regimes and clustered entries invalidate stationary-rate assumptions. Do not weaken gates or relabel dates.' };
  });
}
function costReview(execution) {
  if (execution.symbol !== 'BTCUSDT' || execution.market !== 'spot' || execution.paperOnly !== true || execution.diagnosticOnly !== true || execution.reservedHoldoutConsumed !== false) throw Error('Execution report scope mismatch');
  return execution.visibleCosts.map(r => ({ quoteNotionalUsdt: r.quoteNotionalUsdt, quoteSamples: r.quoteSamples,
    completeVisibleRoundTrips: r.completeVisibleRoundTrips, grossNoFeeBps: r.grossNoFeeBps,
    assumedBybitSpotFeeNetBps: r.assumedBybitSpotFeeNetBps, assumedEuSpotFeeNetBps: r.assumedEuSpotFeeNetBps,
    verdict: 'Same-book spread/depth and fee scenario only; cannot estimate delayed fills, market impact from our orders or realized strategy profit.' }));
}
function main() {
  if (process.argv.length > 2) throw Error('No arguments accepted');
  if (Date.now() >= Date.parse('2026-11-24T00:00:00Z')) throw Error('Development review sealed; no validation preview');
  const plan = read(path.join(prospective.DIR, 'plan.json')); prospective.verify(plan);
  const key = fs.readdirSync(prospective.DIR).filter(n => /^development-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().at(-1)?.slice(0, -5);
  if (!key) throw Error('No immutable development result');
  const dev = prospective.verifySaved(key, plan);
  const readyDir = path.join(BASE, 'btc-shadow-readiness-v1');
  const readyName = fs.readdirSync(readyDir).filter(n => /^\d{4}-.*\.json$/.test(n) && !/receipt|-input/.test(n)).sort().at(-1);
  if (!readyName) throw Error('No readiness result');
  const readiness = checked(path.join(readyDir, readyName));
  const readinessInput = read(path.join(readyDir, readyName.slice(0, -5) + '-input.json'));
  if (hash(readinessInput) !== readiness.inputHash || readiness.symbol !== 'BTCUSDT' || readiness.paperOnly !== true || readiness.diagnosticOnly !== true || readiness.reservedHoldoutConsumed !== false) throw Error('Readiness input/scope mismatch');
  const execution = checked(path.join(BASE, 'btc-execution-shadow-v1', readiness.executionReport));
  if (hash(execution) !== readiness.executionReportHash) throw Error('Linked execution report changed');
  const report = { at: new Date().toISOString(), symbol: 'BTCUSDT', paperOnly: true, diagnosticOnly: true, reservedHoldoutConsumed: false,
    sourceHash: hash(fs.readFileSync(__filename, 'utf8')), planHash: hash(plan), developmentKey: key, developmentHash: hash(dev), readinessHash: hash(readiness),
    executionDataReadyForReview: readiness.readyForExecutionDataReview === true,
    executionReview: readiness.readyForExecutionDataReview === true ? costReview(execution) : [],
    feasibility: feasibility(dev, plan),
    decisions: { changeFrozenCosts: false, changeThresholds: false, changeExits: false, openValidation: false, promoteStrategy: false },
    interpretation: ['Reference global spot taker 0.1% each side; EU sensitivity 0.25%; account fees unverified.',
      'Strategy net retains assumed 2bps slippage each side. Quote views already include visible spread/depth and do not add that fixed slippage again.',
      'No higher-frequency latency claims from ten-second samples. A new measurement design would be needed; no delay parameter search was launched.'] };
  const dir = path.join(BASE, 'btc-research-progress-review-v1'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, key + '.json');
  if (fs.existsSync(file)) {
    const saved = checked(file);
    if (saved.sourceHash !== report.sourceHash || saved.developmentHash !== report.developmentHash) throw Error('Saved review changed; new version required');
    console.log(JSON.stringify({ phase: 'preserved', file })); return;
  }
  fs.writeFileSync(file, JSON.stringify(report, null, 2), { flag: 'wx' });
  fs.writeFileSync(file + '.receipt.json', JSON.stringify({ hash: hash(report) }), { flag: 'wx' });
  console.log(JSON.stringify({ file, executionDataReadyForReview: report.executionDataReadyForReview, executionReview: report.executionReview,
    feasibility: report.feasibility.map(r => ({ name: r.name, episodes: r.episodes, required: r.episodesStillRequired, samePaceTotalIllustration: r.samePaceTotalIllustration })) }));
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { feasibility, costReview, checked, main };
