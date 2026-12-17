'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const MINUTE = 60000;
const LIMITS = { maxBytes: 256 * 1024 * 1024, maxLineBytes: 65536, maxRecords: 500000, maxMinutes: 100000, maxFiles: 366 };
const finite = x => typeof x === 'number' && Number.isFinite(x);
function canonical(x) {
  if (Array.isArray(x)) return '[' + x.map(canonical).join(',') + ']';
  if (x && typeof x === 'object') return '{' + Object.keys(x).sort().map(k => JSON.stringify(k) + ':' + canonical(x[k])).join(',') + '}';
  return JSON.stringify(x);
}
function limits(options) {
  const out = { ...LIMITS, ...options };
  for (const k of Object.keys(LIMITS)) if (!Number.isSafeInteger(out[k]) || out[k] <= 0 || out[k] > LIMITS[k]) throw Error('Invalid bound: ' + k);
  return out;
}
function createAssessment(options = {}) {
  const bound = limits(options), minutes = new Map();
  const counts = { records: 0, metadata: 0, malformed: 0, wrongMarket: 0, exactDuplicates: 0, conflictingRecords: 0 };
  const metadataTypes = Object.create(null);
  return {
    add(row) {
      if (++counts.records > bound.maxRecords) throw Error('Record bound exceeded');
      if (!row || typeof row !== 'object' || Array.isArray(row)) { counts.malformed++; return; }
      if (row.type !== 'minute') { counts.metadata++; const key = String(row.type || 'unknown'); metadataTypes[key] = (metadataTypes[key] || 0) + 1; return; }
      if (row.source !== 'bybit' || row.category !== 'spot' || row.symbol !== 'BTCUSDT') { counts.wrongMarket++; return; }
      if (!Number.isSafeInteger(row.minute) || row.minute < 0 || row.minute % MINUTE) { counts.malformed++; return; }
      const signature = canonical(row), old = minutes.get(row.minute);
      if (old) {
        old.recordCount++;
        if (old.signatures.has(signature)) counts.exactDuplicates++;
        else { old.signatures.add(signature); old.conflict = true; counts.conflictingRecords++; }
        return;
      }
      if (minutes.size >= bound.maxMinutes) throw Error('Minute bound exceeded');
      minutes.set(row.minute, { row: { ...row }, recordHash: createHash('sha256').update(JSON.stringify(row)).digest('hex'), recordCount: 1, signatures: new Set([signature]), conflict: false });
    },
    finish() {
      const rows = [...minutes.values()].sort((a, b) => a.row.minute - b.row.minute).map(x => ({ ...x.row, aggregateRecordHash: x.recordHash, aggregateRecordCount: x.recordCount, quality: x.conflict ? 'conflicting' : x.row.partial !== false ? 'partial' : validAggregate(x.row) ? 'complete' : 'invalid' }));
      return { counts: { ...counts }, metadataTypes: { ...metadataTypes }, rows };
    }
  };
}
function validAggregate(r) {
  return Number.isSafeInteger(r.bookSamples) && r.bookSamples > 0 && Number.isSafeInteger(r.trades) && r.trades > 0 &&
    finite(r.meanSpreadBps) && r.meanSpreadBps >= 0 && finite(r.open) && r.open > 0 && finite(r.close) && r.close > 0 &&
    ['firstTradeTime', 'lastTradeTime', 'lastEventTime', 'lastBookEventTime'].every(k => finite(r[k]) && r[k] >= r.minute && r[k] < r.minute + MINUTE) &&
    r.firstTradeTime <= r.lastTradeTime && ['lastReceiveTime', 'lastBookReceiveTime'].every(k => finite(r[k]) && r[k] >= 0);
}
function assessQuality(records, options) {
  const a = createAssessment(options); for (const row of records) a.add(row); return a.finish();
}
function distribution(values) {
  const v = values.filter(finite).sort((a, b) => a - b);
  const q = p => v.length ? v[Math.floor((v.length - 1) * p)] : null;
  return { count: v.length, min: q(0), p50: q(.5), p90: q(.9), p95: q(.95), p99: q(.99), max: q(1) };
}
function summarize(assessment, { costHurdleBps = 20 } = {}) {
  if (!finite(costHurdleBps) || costHurdleBps < 0) throw Error('Invalid cost hurdle');
  const good = assessment.rows.filter(r => r.quality === 'complete'), windows = [];
  for (const r of good) {
    const last = windows[windows.length - 1];
    if (last && last.endExclusive === r.minute) { last.endExclusive += MINUTE; last.samples++; }
    else windows.push({ start: r.minute, endExclusive: r.minute + MINUTE, samples: 1 });
  }
  const qualityCounts = {};
  for (const r of assessment.rows) qualityCounts[r.quality] = (qualityCounts[r.quality] || 0) + 1;
  const movement = good.map(r => Math.abs(r.close / r.open - 1) * 10000);
  return { market: 'BYBIT SPOT BTCUSDT', counts: assessment.counts, metadataTypes: assessment.metadataTypes, qualityCounts, coverageWindows: windows,
    minuteMeanSpreadBps: distribution(good.map(r => r.meanSpreadBps)), bookSamplesPerMinute: distribution(good.map(r => r.bookSamples)),
    bookSamples: good.reduce((s, r) => s + r.bookSamples, 0), tradeSamples: good.reduce((s, r) => s + r.trades, 0),
    tradeReceiveMinusEventMs: distribution(good.map(r => r.lastReceiveTime - r.lastEventTime)),
    bookReceiveMinusEventMs: distribution(good.map(r => r.lastBookReceiveTime - r.lastBookEventTime)),
    absoluteOpenCloseMovementBps: distribution(movement), costHurdleBps, minutesMovementAboveHurdle: movement.filter(v => v > costHurdleBps).length,
    limitations: ['Descriptive minute aggregates only; no interpolation or fill simulation.', 'Spread percentiles are unweighted percentiles of minute means, not quote percentiles.', 'Lags use last event/receive pairs only; negative values may reflect clock skew.', 'Gross endpoint movement versus a user-specified round-trip cost hurdle is not achievable profit.', 'Endpoint touch cannot establish intraminute path, limit fill, queue position, or maker profitability.', 'Collector rows lack aggregate publication timestamps; historical joins require independent availability evidence.'] };
}
function joinOpportunities(assessment, opportunities, { windowMinutes = 1, lagMinutes = 0, maxAgeMs = 120000, availabilityByMinute = {} } = {}) {
  if (!Number.isSafeInteger(windowMinutes) || windowMinutes < 1 || windowMinutes > 1440 ||
    !Number.isSafeInteger(lagMinutes) || lagMinutes < 0 || lagMinutes > 5 || !finite(maxAgeMs) || maxAgeMs < 0) throw Error('Invalid join options');
  const index = new Map(assessment.rows.map(r => [r.minute, r]));
  return opportunities.map(op => {
    const decisionTime = typeof op === 'number' ? op : op && op.decisionTime;
    const result = { opportunity: op, accepted: false };
    if (!finite(decisionTime)) return { ...result, reason: 'invalid-decision-time' };
    const end = Math.floor(decisionTime / MINUTE) * MINUTE - lagMinutes * MINUTE;
    const rows = [];
    for (let t = end - windowMinutes * MINUTE; t < end; t += MINUTE) {
      const r = index.get(t);
      if (!r) return { ...result, reason: 'missing', minute: t };
      if (r.quality !== 'complete') return { ...result, reason: r.quality, minute: t };
      if (r.source !== 'bybit' || r.category !== 'spot' || r.symbol !== 'BTCUSDT' || !validAggregate(r)) return { ...result, reason: 'invalid-market-or-aggregate', minute: t };
      const available = availabilityByMinute[t];
      if (!finite(available) || available < Math.max(t + MINUTE, r.lastReceiveTime, r.lastBookReceiveTime)) return { ...result, reason: 'unknown-or-invalid-availability', minute: t };
      if (available >= decisionTime) return { ...result, reason: 'not-available', minute: t };
      if (decisionTime - Math.min(r.lastReceiveTime, r.lastBookReceiveTime) > maxAgeMs) return { ...result, reason: 'stale', minute: t };
      rows.push({ ...r });
    }
    return { ...result, accepted: true, rows };
  });
}
async function auditFiles(files, options = {}) {
  const a = createAssessment(options);
  await readBoundedJsonl(files, options, row => a.add(row));
  return a.finish();
}
async function readBoundedJsonl(files, options, add) {
  const bound = limits(options);
  if (files.length > bound.maxFiles) throw Error('File bound exceeded');
  let bytes = 0, records = 0;
  function consume(line) {
    if (++records > bound.maxRecords) throw Error('Record bound exceeded');
    let row = null;
    if (line !== null) { try { row = JSON.parse(line.toString('utf8')); } catch (e) { if (!(e instanceof SyntaxError)) throw e; } }
    add(row);
  }
  for (const file of files) {
    let pending = Buffer.alloc(0);
    for await (const chunk of fs.createReadStream(file, { highWaterMark: 65536 })) {
      bytes += chunk.length; if (bytes > bound.maxBytes) throw Error('Byte bound exceeded');
      pending = Buffer.concat([pending, chunk]);
      let i;
      while ((i = pending.indexOf(10)) >= 0) {
        if (i > bound.maxLineBytes) throw Error('Line bound exceeded');
        consume(pending.subarray(0, i)); pending = pending.subarray(i + 1);
      }
      if (pending.length > bound.maxLineBytes) throw Error('Line bound exceeded');
    }
    // An unterminated tail may be a concurrent append; never interpret it as complete.
    if (pending.length) consume(null);
  }
}
function createPublicationAssessment(assessment, bound, asOfMs) {
  if (!Number.isSafeInteger(asOfMs) || asOfMs < 0) throw Error('Invalid asOfMs');
  const index = new Map(), receipts = new Map();
  for (const r of assessment.rows) {
    if (index.size >= bound.maxMinutes) throw Error('Assessment minute bound exceeded');
    index.set(r.minute, index.has(r.minute) ? null : r);
  }
  const counts = { records: 0, malformed: 0, acceptedMinutes: 0, rejectedMinutes: 0, duplicateMinutes: 0 };
  return {
    add(r) {
      if (++counts.records > bound.maxRecords) throw Error('Record bound exceeded');
      if (!r || !Number.isSafeInteger(r.minute) || r.minute < 0 || r.minute % MINUTE) { counts.malformed++; return; }
      if (receipts.has(r.minute)) { receipts.get(r.minute).duplicate = true; return; }
      if (receipts.size >= bound.maxMinutes) throw Error('Receipt minute bound exceeded');
      receipts.set(r.minute, { row: r, duplicate: false });
    },
    finish() {
      const availabilityByMinuteMs = {}, rejectionCounts = {}, delays = [];
      for (const [minute, receipt] of receipts) {
        const r = receipt.row, aggregate = index.get(minute);
        let reason = null;
        if (receipt.duplicate) { reason = 'duplicate-receipt'; counts.duplicateMinutes++; }
        else if (r.symbol !== 'BTCUSDT' || r.category !== 'spot') reason = 'wrong-market';
        else if (!aggregate || aggregate.quality !== 'complete' || aggregate.partial !== false ||
          aggregate.source !== 'bybit' || aggregate.category !== 'spot' || aggregate.symbol !== 'BTCUSDT' ||
          !validAggregate(aggregate) || aggregate.aggregateRecordCount !== 1) reason = 'nonunique-or-incomplete-aggregate';
        else if (typeof r.recordHash !== 'string' || !/^[a-f0-9]{64}$/.test(r.recordHash) || r.recordHash !== aggregate.aggregateRecordHash) reason = 'hash-mismatch';
        else if (!Number.isSafeInteger(r.availableAt) || r.availableAt < Math.max(minute + MINUTE, aggregate.lastReceiveTime, aggregate.lastBookReceiveTime)) reason = 'invalid-availability';
        else if (r.availableAt > asOfMs) reason = 'future-publication';
        if (reason) { counts.rejectedMinutes++; rejectionCounts[reason] = (rejectionCounts[reason] || 0) + 1; }
        else { availabilityByMinuteMs[minute] = r.availableAt; counts.acceptedMinutes++; delays.push(r.availableAt - minute - MINUTE); }
      }
      return { availabilityByMinuteMs, summary: { asOfMs, counts: { ...counts }, rejectionCounts,
        publicationDelayAfterMinuteEndMs: distribution(delays) } };
    }
  };
}
function assessSpotPublicationAvailability({ assessment, receipts, bounds = {}, asOfMs }) {
  const a = createPublicationAssessment(assessment, limits(bounds), asOfMs);
  for (const receipt of receipts) a.add(receipt);
  return a.finish();
}
async function readSpotPublicationAvailability({ assessment, directory = path.join(__dirname, '../reports/market-flow-spot'),
  bounds = {}, asOfMs = Date.now() } = {}) {
  const bound = limits(bounds), a = createPublicationAssessment(assessment, bound, asOfMs), files = [];
  for await (const entry of await fs.promises.opendir(directory)) {
    if (!entry.name.startsWith('availability-') || !entry.name.endsWith('.jsonl')) continue;
    const match = /^availability-(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(entry.name);
    const date = match && new Date(match[1] + 'T00:00:00.000Z');
    if (!match || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== match[1]) throw Error('Invalid publication ISO filename: ' + entry.name);
    if (!entry.isFile()) throw Error('Publication input must be a regular file: ' + entry.name);
    files.push(path.join(directory, entry.name));
    if (files.length > bound.maxFiles) throw Error('File bound exceeded');
  }
  files.sort();
  await readBoundedJsonl(files, bounds, r => a.add(r));
  return { sourceFiles: files, ...a.finish() };
}
async function readSpotExecutionAudit({ bounds = {}, costHurdleBps = 20 } = {}) {
  const dir = path.join(path.resolve(__dirname, '..'), 'reports/market-flow-spot');
  const bound = limits(bounds), files = [];
  // Directory iteration avoids collecting an unbounded file-name list before checking limits.
  for await (const entry of await fs.promises.opendir(dir)) {
    if (!/^bybit-spot-.*\.jsonl$/.test(entry.name)) continue;
    if (!entry.isFile()) throw Error('Spot input must be a regular file: ' + entry.name);
    files.push(path.join(dir, entry.name));
    if (files.length > bound.maxFiles) throw Error('File bound exceeded');
  }
  files.sort();
  const assessment = await auditFiles(files, bounds);
  return { schemaVersion: 1, market: { venue: 'bybit', category: 'spot', symbol: 'BTCUSDT' },
    sourceFiles: files, assessment, summary: summarize(assessment, { costHurdleBps }) };
}
function joinSpotExecutionOpportunities({ assessment, opportunities, windowMinutes = 1, lagMinutes = 0,
  maxAgeMs = 120000, availabilityByMinuteMs = {} }) {
  const normalized = opportunities.map(op => ({ decisionTime: op && op.decisionTimeMs }));
  return joinOpportunities(assessment, normalized, { windowMinutes, lagMinutes, maxAgeMs, availabilityByMinute: availabilityByMinuteMs })
    .map((joined, i) => {
      const opportunity = opportunities[i], decisionTimeMs = opportunity && opportunity.decisionTimeMs;
      const end = finite(decisionTimeMs) ? Math.floor(decisionTimeMs / MINUTE) * MINUTE - lagMinutes * MINUTE : null;
      return { opportunityId: opportunity && opportunity.opportunityId != null ? opportunity.opportunityId : null,
        opportunity, decisionTimeMs: finite(decisionTimeMs) ? decisionTimeMs : null,
        accepted: joined.accepted, rejectionReason: joined.reason || null, rejectedMinuteMs: joined.minute ?? null,
        windowStartMs: end === null ? null : end - windowMinutes * MINUTE, windowEndExclusiveMs: end,
        minutes: joined.rows || [] };
    });
}
async function main() {
  const args = process.argv.slice(2); let output = null;
  if (args.length) {
    if (args.length !== 2 || args[0] !== '--output' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,100}\.json$/.test(args[1])) throw Error('Usage: node scripts/btc_spot_execution_quality.js [--output NEW_NAME.json]');
    output = args[1];
  }
  const root = path.resolve(__dirname, '..');
  const { assessment, summary: report } = await readSpotExecutionAudit();
  const publication = await readSpotPublicationAvailability({ assessment });
  report.publicationAvailability = publication.summary;
  const json = JSON.stringify(report, null, 2) + '\n';
  if (output) fs.writeFileSync(path.join(root, 'reports/research-campaigns', output), json, { flag: 'wx' });
  else process.stdout.write(json);
}
module.exports = { assessQuality, joinOpportunities, summarize, auditFiles, readSpotExecutionAudit, joinSpotExecutionOpportunities,
  readSpotPublicationAvailability, assessSpotPublicationAvailability };
if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
