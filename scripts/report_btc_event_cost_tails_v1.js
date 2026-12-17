const fs = require('fs'), path = require('path');
const protocol = require('./btc_event_flow_protocol_v1');
const { DENSE_OFFSETS } = require('./btc_event_flow_measurement_v1');
const { sweep, costViews } = require('./btc_shadow_book_v1');
const MINUTE = 60000, NOTIONALS = [100, 1000, 10000];
function distribution(values) {
  if (values.some(x => !Number.isFinite(x))) throw Error('Non-finite measurement');
  const a = [...values].sort((x, y) => x - y);
  const percentile = p => a.length ? a[Math.max(0, Math.ceil(p * a.length) - 1)] : null;
  return { count: a.length, median: percentile(.5), p95: percentile(.95), p99: percentile(.99),
    tailSampleWarning: a.length < 100 ? 'Fewer than 100 samples; p99 is not a stable tail estimate' : null };
}
function validBook(q) {
  for (const [side, direction] of [[q.bids, -1], [q.asks, 1]]) {
    if (!Array.isArray(side) || !side.length || side.length > 50) return false;
    for (let i = 0; i < side.length; i++) {
      const [price, size] = side[i];
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(size) || size <= 0) return false;
      if (i && direction * (price - side[i - 1][0]) <= 0) return false;
    }
  }
  return q.bids[0][0] < q.asks[0][0];
}
function analyze(rows, start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) throw Error('Invalid window');
  const anchors = new Map();
  // Include fully elapsed scheduled bursts, even when no sample was recorded.
  for (let a = Math.ceil(start / MINUTE) * MINUTE; a + 2075 <= end; a += MINUTE) anchors.set(a, new Map());
  let ignoredImmatureQuotes = 0;
  for (const q of rows.filter(r => r.type === 'dense-quote')) {
    if (!Number.isSafeInteger(q.anchor) || q.anchor % MINUTE || !DENSE_OFFSETS.includes(q.requestedOffsetMs)) throw Error('Invalid dense schedule');
    if (!Number.isFinite(q.at) || !Number.isFinite(q.receivedAt) || !Number.isFinite(q.eventAt) || !Number.isFinite(q.schedulerDelayMs) || q.at !== q.anchor + q.actualOffsetMs || q.actualOffsetMs !== q.requestedOffsetMs + q.schedulerDelayMs) throw Error('Invalid dense timestamps');
    if (!anchors.has(q.anchor)) { ignoredImmatureQuotes++; continue; }
    const samples = anchors.get(q.anchor);
    if (samples.has(q.requestedOffsetMs)) throw Error('Duplicate dense sample');
    let reason = null;
    if (q.schedulerDelayMs < 0 || q.schedulerDelayMs > 75) reason = 'lateScheduler';
    else if (q.at < q.receivedAt || q.at - q.receivedAt > 1000 || Math.abs(q.at - q.eventAt) > 5000) reason = 'staleQuote';
    else if (!validBook(q)) reason = 'invalidBook';
    samples.set(q.requestedOffsetMs, { q, reason });
  }
  const cells = [];
  for (const offset of DENSE_OFFSETS) for (const notional of NOTIONALS) {
    const counts = { expected: anchors.size, absent: 0, lateScheduler: 0, staleQuote: 0, invalidBook: 0, incompleteDepth: 0, usable: 0,
      paired: 0, missingBaseline: 0, unusableBaseline: 0, incompleteBaselineDepth: 0 };
    const metrics = Object.fromEntries(['sameBookGrossBps', 'assumedBybitSpotFeeNetBps', 'assumedEuSpotFeeNetBps', 'sameBookLossBps', 'assumedBybitSpotLossBps', 'buyVwapChangeBps', 'midMovementBps', 'spreadDepthChangeBps'].map(k => [k, []]));
    for (const samples of anchors.values()) {
      const current = samples.get(offset);
      if (!current) { counts.absent++; continue; }
      if (current.reason) { counts[current.reason]++; continue; }
      const q = current.q, buy = sweep(q.asks, notional, 'quote');
      const sell = buy.complete ? sweep(q.bids, buy.base, 'base') : null;
      if (!buy.complete || !sell?.complete) { counts.incompleteDepth++; continue; }
      counts.usable++;
      const views = costViews(notional, sell.quote);
      metrics.sameBookGrossBps.push(views.grossNoFeeBps);
      metrics.assumedBybitSpotFeeNetBps.push(views.assumedBybitSpotFeeNetBps);
      metrics.assumedEuSpotFeeNetBps.push(views.assumedEuSpotFeeNetBps);
      metrics.sameBookLossBps.push(-views.grossNoFeeBps);
      metrics.assumedBybitSpotLossBps.push(-views.assumedBybitSpotFeeNetBps);
      const baseline = samples.get(0);
      if (!baseline) { counts.missingBaseline++; continue; }
      if (baseline.reason) { counts.unusableBaseline++; continue; }
      const first = sweep(baseline.q.asks, notional, 'quote');
      if (!first.complete) { counts.incompleteBaselineDepth++; continue; }
      counts.paired++;
      const mid0 = (baseline.q.bids[0][0] + baseline.q.asks[0][0]) / 2;
      const mid1 = (q.bids[0][0] + q.asks[0][0]) / 2;
      const change = (buy.vwap - first.vwap) / first.vwap * 10000;
      const movement = (mid1 - mid0) / first.vwap * 10000;
      metrics.buyVwapChangeBps.push(change);
      metrics.midMovementBps.push(movement);
      metrics.spreadDepthChangeBps.push(change - movement);
    }
    cells.push({ requestedOffsetMs: offset, quoteNotionalUSDT: notional, counts,
      distributionsBps: Object.fromEntries(Object.entries(metrics).map(([k, v]) => [k, distribution(v)])) });
  }
  return { expectedBursts: anchors.size, ignoredImmatureQuotes, cells };
}
function main() {
  if (process.argv.length > 2) throw Error('No arguments accepted');
  const plan = protocol.readPlan(); protocol.verify(plan);
  const now = Date.now();
  if (now >= plan.developmentEnd) throw Error('Diagnostics sealed; no reserved-period preview');
  const date = new Date(now).toISOString().slice(0, 10), file = path.join(protocol.DATA, date + '.jsonl');
  if (!fs.existsSync(file)) { console.log(JSON.stringify({ phase: 'waiting-for-measurements' })); return; }
  if (fs.statSync(file).size > 64 * 1024 * 1024) throw Error('Journal cap exceeded');
  const raw = fs.readFileSync(file, 'utf8'), prefix = raw.slice(0, raw.lastIndexOf('\n') + 1);
  const rows = prefix.split('\n').filter(Boolean).map(JSON.parse), planHash = protocol.hash(plan);
  if (rows.some(r => r.symbol !== 'BTCUSDT' || r.market !== 'spot' || r.paperOnly !== true || r.protocolHash !== planHash)) throw Error('Journal scope mismatch');
  const times = rows.map(r => r.minute ?? r.at);
  const dayStart = Date.parse(date + 'T00:00:00Z');
  if (times.some(t => !Number.isFinite(t) || t < dayStart || t > now)) throw Error('Invalid journal time');
  if (!rows.length) { console.log(JSON.stringify({ phase: 'waiting-for-measurements' })); return; }
  const report = { at: new Date(now).toISOString(), diagnosticOnly: true, paperOnly: true, symbol: 'BTCUSDT', market: 'spot', reservedHoldoutConsumed: false,
    protocolHash: planHash, sourceHash: protocol.hash(fs.readFileSync(__filename, 'utf8')),
    dependencyHashes: Object.fromEntries(['btc_event_flow_protocol_v1.js', 'btc_event_flow_measurement_v1.js', 'btc_shadow_book_v1.js'].map(name => [name, protocol.hash(fs.readFileSync(path.join(__dirname, name), 'utf8'))])),
    journal: { file, bytes: Buffer.byteLength(prefix), hash: protocol.hash(prefix), incompleteTrailingLineIgnored: prefix.length !== raw.length },
    windowStart: Math.min(...times), windowEnd: now, ...analyze(rows, Math.min(...times), now),
    notes: ['Today UTC only, from first journal evidence; pre-start time is not claimed as coverage. Missing bursts after that remain in denominators.',
      'Nearest-rank empirical percentiles; overlapping samples are dependent. No strategy returns or hypothesis tests.',
      'Positive loss/change means worse for a buyer. Gross/net percentiles describe signed same-book round trips; use positive loss p95/p99 for costly tails.',
      'Buy VWAP change = mid movement + spread/depth change on the baseline VWAP denominator, per pair. Marginal percentiles do not add.',
      'Global assumed Bybit spot taker 0.1% per side, EU sensitivity 0.25%; actual account fees unverified. Visible spread/depth included, no extra fixed slippage.',
      'Predetermined receiver-clock delays are not measured execution latency or fills. Missing quotes are not imputed; tail distributions remain conditional on usable observations.'] };
  const dir = path.join(protocol.DIR, 'execution-cost-tails'); fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, report.at.replace(/[:.]/g, '-') + '.json');
  fs.writeFileSync(out, JSON.stringify(report, null, 2), { flag: 'wx' });
  fs.writeFileSync(out + '.receipt.json', JSON.stringify({ hash: protocol.hash(report), sourceHash: report.sourceHash, journalHash: report.journal.hash }), { flag: 'wx' });
  console.log(JSON.stringify({ file: out, expectedBursts: report.expectedBursts, cells: report.cells }));
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { distribution, analyze, main };
