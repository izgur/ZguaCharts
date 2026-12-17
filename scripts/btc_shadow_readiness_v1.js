const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..'), DIR = path.join(ROOT, 'reports/research-campaigns/btc-shadow-readiness-v1');
const MINUTE = 60000, DAY = 86400000;
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const POLICY = Object.freeze({ minimumHours: 24, quoteStepMs: 10000, minimumQuoteBinCoveragePct: 95,
  minimumComparableMinuteCoveragePct: 95, maximumQuoteGapMs: 180000, maximumMismatchedMinutes: 0 });
function assess(input) {
  if (!Number.isSafeInteger(input.asOfMs) || input.asOfMs >= Date.parse('2026-11-24T00:00:00Z')) throw Error('Development diagnostics only');
  const quotes = input.quoteTimes;
  if (!Array.isArray(quotes) || quotes.length > 20000 || quotes.some(t => !Number.isSafeInteger(t) || t > input.asOfMs || t < input.asOfMs - DAY - 15000)) throw Error('Invalid bounded quote times');
  if (!Array.isArray(input.reconciledMinutes) || input.reconciledMinutes.length > 3000) throw Error('Invalid bounded minute input');
  const times = [...new Set(quotes)].sort((a, b) => a - b);
  const firstQuoteAt = input.firstQuoteAt ?? times[0];
  if (firstQuoteAt !== undefined && (!Number.isSafeInteger(firstQuoteAt) || firstQuoteAt > input.asOfMs || firstQuoteAt < input.asOfMs - 2 * DAY || times.length && firstQuoteAt > times[0])) throw Error('Invalid collection start');
  const observedSpanMs = firstQuoteAt !== undefined ? input.asOfMs - firstQuoteAt : 0;
  const start = Math.max(input.asOfMs - DAY, times[0] ?? input.asOfMs), failures = [];
  const quoteFrom = Math.ceil(start / POLICY.quoteStepMs) * POLICY.quoteStepMs;
  const quoteTo = Math.floor(input.asOfMs / POLICY.quoteStepMs) * POLICY.quoteStepMs;
  const expectedQuoteBins = Math.max(0, (quoteTo - quoteFrom) / POLICY.quoteStepMs);
  const occupiedBins = new Set(times.filter(t => t >= quoteFrom && t < quoteTo).map(t => Math.floor(t / POLICY.quoteStepMs)));
  const quoteCoveragePct = expectedQuoteBins ? 100 * occupiedBins.size / expectedQuoteBins : null;
  const boundaries = [start, ...times.filter(t => t >= start), input.asOfMs].sort((a, b) => a - b);
  const maximumQuoteGapMs = boundaries.slice(1).reduce((m, t, i) => Math.max(m, t - boundaries[i]), 0);
  // Allow the collector's fixed publication grace before requiring a complete minute.
  const minuteFrom = Math.ceil(start / MINUTE) * MINUTE;
  const minuteTo = Math.floor((input.asOfMs - 15000) / MINUTE) * MINUTE;
  const expectedComparableMinutes = Math.max(0, (minuteTo - minuteFrom) / MINUTE);
  const seen = new Set();
  for (const r of input.reconciledMinutes) {
    if (!Number.isSafeInteger(r.minute) || r.minute % MINUTE || seen.has(r.minute) || typeof r.agrees !== 'boolean') throw Error('Invalid/duplicate reconciliation minute');
    seen.add(r.minute);
  }
  const matched = input.reconciledMinutes.filter(r => r.minute >= minuteFrom && r.minute < minuteTo);
  const comparableCoveragePct = expectedComparableMinutes ? 100 * matched.length / expectedComparableMinutes : null;
  const mismatchCount = matched.filter(r => !r.agrees).length;
  if (observedSpanMs < DAY) failures.push('less_than_24_hours_observed');
  if (!(quoteCoveragePct >= POLICY.minimumQuoteBinCoveragePct)) failures.push('insufficient_quote_time_coverage');
  if (!(comparableCoveragePct >= POLICY.minimumComparableMinuteCoveragePct)) failures.push('insufficient_complete_comparable_minutes');
  if (maximumQuoteGapMs > POLICY.maximumQuoteGapMs) failures.push('quote_gap_exceeds_three_minutes');
  if (mismatchCount > POLICY.maximumMismatchedMinutes) failures.push('collector_disagreement_requires_audit');
  return { observedHours: observedSpanMs / 3600000, expectedQuoteBins, occupiedQuoteBins: occupiedBins.size, quoteCoveragePct,
    maximumQuoteGapMs, expectedComparableMinutes, completeComparableMinutes: matched.length, comparableCoveragePct,
    mismatchCount, failures, readyForExecutionDataReview: failures.length === 0, strategyQualified: false,
    note: 'Data-quality review gate only, not profitability, independent samples, verified fills or permission to change frozen fees/slippage.' };
}
function main() {
  if (process.argv.length > 2) throw Error('No arguments accepted');
  const asOfMs = Date.now();
  if (asOfMs >= Date.parse('2026-11-24T00:00:00Z')) throw Error('Development diagnostics sealed; no validation preview');
  const reportDir = path.join(ROOT, 'reports/research-campaigns/btc-execution-shadow-v1');
  const name = fs.readdirSync(reportDir).filter(n => /^\d{4}-.*\.json$/.test(n) && !n.endsWith('.receipt.json')).sort().at(-1);
  if (!name) throw Error('Run execution-shadow report first');
  const report = JSON.parse(fs.readFileSync(path.join(reportDir, name)));
  const receipt = JSON.parse(fs.readFileSync(path.join(reportDir, name + '.receipt.json')));
  if (hash(report) !== receipt.hash || report.symbol !== 'BTCUSDT' || report.market !== 'spot' || report.paperOnly !== true || report.reservedHoldoutConsumed !== false || report.diagnosticOnly !== true) throw Error('Shadow report receipt/scope mismatch');
  const at = Date.parse(report.at);
  if (!Number.isSafeInteger(at) || at > asOfMs || asOfMs - at > 300000) throw Error('Fresh execution report required; maximum age five minutes');
  const quoteTimes = []; let firstQuoteAt;
  for (const day of [at - DAY, at].map(t => new Date(t).toISOString().slice(0, 10))) {
    const file = path.join(ROOT, 'reports/market-execution-shadow', day + '.jsonl');
    if (!fs.existsSync(file)) continue;
    if (fs.statSync(file).size > 128 * 1024 * 1024) throw Error('Journal read cap exceeded');
    const text = fs.readFileSync(file, 'utf8');
    const rows = text.slice(0, text.lastIndexOf('\n') + 1).split('\n').filter(Boolean).map(JSON.parse);
    for (const r of rows) if (r.type === 'quote' && r.at <= at) {
      if (r.symbol !== 'BTCUSDT' || r.market !== 'spot' || r.paperOnly !== true) throw Error('Unsafe quote scope');
      if (firstQuoteAt === undefined || r.at < firstQuoteAt) firstQuoteAt = r.at;
      if (r.at >= at - DAY) quoteTimes.push(r.at);
    }
  }
  const input = { asOfMs: at, firstQuoteAt, quoteTimes, reconciledMinutes: report.minuteReconciliation.rows };
  const result = { at: new Date().toISOString(), asOfMs: at, symbol: 'BTCUSDT', paperOnly: true, diagnosticOnly: true,
    reservedHoldoutConsumed: false, policy: POLICY, sourceHash: hash(fs.readFileSync(__filename, 'utf8')),
    executionReport: name, executionReportHash: hash(report), inputHash: hash(input), ...assess(input),
    costs: 'No strategy returns scored. Gross/assumed-Bybit-fee/net quote-cost views remain in the linked execution report.' };
  fs.mkdirSync(DIR, { recursive: true });
  const file = path.join(DIR, report.at.replace(/[:.]/g, '-') + '.json');
  if (fs.existsSync(file)) {
    const saved = JSON.parse(fs.readFileSync(file)), savedReceipt = JSON.parse(fs.readFileSync(file + '.receipt.json'));
    const savedInput = JSON.parse(fs.readFileSync(file.slice(0, -5) + '-input.json'));
    if (hash(saved) !== savedReceipt.hash || hash(savedInput) !== saved.inputHash || saved.inputHash !== result.inputHash || saved.sourceHash !== result.sourceHash || saved.executionReportHash !== result.executionReportHash) throw Error('Readiness receipt/input/source changed');
    console.log(JSON.stringify({ phase: 'preserved', file })); return;
  }
  for (const [suffix, value] of [['-input.json', input], ['.json', result], ['.json.receipt.json', { hash: hash(result) }]]) {
    const target = file.slice(0, -5) + suffix;
    fs.writeFileSync(target, JSON.stringify(value, null, 2), { flag: 'wx' });
  }
  console.log(JSON.stringify({ file, ...assess(input) }));
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { assess, POLICY, main };
