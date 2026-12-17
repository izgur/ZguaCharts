const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..'), DIR = path.join(ROOT, 'reports/market-execution-shadow');
const hash = x => crypto.createHash('sha256').update(x).digest('hex');
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
function lines(file) {
  if (fs.statSync(file).size > 128 * 1024 * 1024) throw Error('Journal exceeds bounded read');
  const text = fs.readFileSync(file, 'utf8');
  return text.slice(0, text.lastIndexOf('\n') + 1).split('\n').filter(Boolean).map(JSON.parse);
}
function reconcile(shadow, primary) {
  const a = new Map(), b = new Map();
  for (const r of shadow) { if (a.has(r.minute)) throw Error('Duplicate shadow minute'); a.set(r.minute, r); }
  for (const r of primary) {
    if (b.has(r.minute)) b.set(r.minute, null); else b.set(r.minute, r);
  }
  const rows = [];
  for (const [minute, s] of a) {
    const p = b.get(minute); if (s.partial !== false || !p || p.partial !== false) continue;
    const difference = Math.max(Math.abs(s.buyNotional - p.buyNotional), Math.abs(s.sellNotional - p.sellNotional));
    const tolerance = Math.max(1e-6, (p.buyNotional + p.sellNotional) * 1e-10);
    rows.push({ minute, primaryTrades: p.trades, shadowTrades: s.trades, maximumNotionalDifference: difference,
      agrees: p.trades === s.trades && difference <= tolerance });
  }
  return { completeComparableMinutes: rows.length, matchedMinutes: rows.filter(r => r.agrees).length,
    mismatchedMinutes: rows.filter(r => !r.agrees).length, rows,
    note: 'Two independent public subscriptions; agreement supports aggregation consistency, not exchange-wide completeness. Disagreement needs audit, never retroactive replacement.' };
}
function summarize(quotes) {
  return [100, 1000, 10000].map(size => {
    const rows = quotes.flatMap(q => q.sweeps.filter(s => s.quoteNotional === size && s.costViews));
    return { quoteNotionalUsdt: size, quoteSamples: quotes.length, completeVisibleRoundTrips: rows.length,
      grossNoFeeBps: mean(rows.map(r => r.costViews.grossNoFeeBps)),
      assumedBybitSpotFeeNetBps: mean(rows.map(r => r.costViews.assumedBybitSpotFeeNetBps)),
      assumedEuSpotFeeNetBps: mean(rows.map(r => r.costViews.assumedEuSpotFeeNetBps)) };
  });
}
function main() {
  if (process.argv.length > 2) throw Error('No arguments accepted');
  const now = Date.now();
  if (now >= Date.parse('2026-11-24T00:00:00Z')) throw Error('Shadow development diagnostics sealed; no validation-period preview');
  const days = [now - 86400000, now].map(t => new Date(t).toISOString().slice(0, 10));
  const shadow = [], primary = [], sources = [];
  for (const day of days) for (const [dir, name, into] of [[DIR, day + '.jsonl', shadow], [path.join(ROOT, 'reports/market-flow-spot'), 'bybit-spot-' + day + '.jsonl', primary]]) {
    const file = path.join(dir, name); if (!fs.existsSync(file)) continue;
    const rows = lines(file); into.push(...rows); sources.push({ file: path.relative(ROOT, file), rows: rows.length, hash: hash(JSON.stringify(rows)) });
  }
  if (shadow.some(r => r.symbol !== 'BTCUSDT' || r.market !== 'spot' || r.paperOnly !== true || r.diagnosticOnly !== true)) throw Error('Unsafe shadow scope');
  const quotes = shadow.filter(r => r.type === 'quote' && r.at <= now), trades = shadow.filter(r => r.type === 'trade-minute' && r.publishedAt <= now);
  const report = { at: new Date(now).toISOString(), symbol: 'BTCUSDT', market: 'spot', paperOnly: true, diagnosticOnly: true,
    reservedHoldoutConsumed: false, sourceHash: hash(fs.readFileSync(__filename)), sources,
    quotes: quotes.length, minuteReconciliation: reconcile(trades, primary.filter(r => r.type === 'minute')),
    visibleCosts: summarize(quotes), meanSpreadBps: mean(quotes.map(r => r.spreadBps)),
    apparentLagMs: { minimum: quotes.length ? Math.min(...quotes.map(r => r.apparentTransportLagMs)) : null,
      mean: mean(quotes.map(r => r.apparentTransportLagMs)), maximum: quotes.length ? Math.max(...quotes.map(r => r.apparentTransportLagMs)) : null },
    caveats: ['Same-book immediate round-trip depth estimates, not actual fills, expected strategy returns or realized profit.',
      'Global spot taker reference 0.1% per side; EU 0.25%. Account fees unverified. Spread and depth included; no extra assumed slippage added.',
      'Apparent exchange-to-receiver lag includes clock offset; network latency and future execution impact are not identified.',
      'No maker assumptions, future price outcomes, orders, leverage, threshold fitting or candidate changes.',
      'Only five raw trade examples per minute retained; full raw trade reconstruction is unavailable.'] };
  const out = path.join(ROOT, 'reports/research-campaigns/btc-execution-shadow-v1'); fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, new Date(now).toISOString().replace(/[:.]/g, '-') + '.json');
  fs.writeFileSync(file, JSON.stringify(report, null, 2), { flag: 'wx' });
  fs.writeFileSync(file + '.receipt.json', JSON.stringify({ hash: hash(JSON.stringify(report)) }), { flag: 'wx' });
  console.log(JSON.stringify({ file, quotes: report.quotes, minuteReconciliation: report.minuteReconciliation, visibleCosts: report.visibleCosts }));
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { reconcile, summarize, main };
