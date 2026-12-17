const fs = require('fs'), path = require('path');
const { ShadowBook, TradeMinutes } = require('./btc_shadow_book_v1');
const HARD_END = Date.parse('2026-12-30T23:00:00Z');
function socketTimedOut(state, now, attemptStartedAt, lastMessageAt) {
  return (state === 0 && now - attemptStartedAt >= 15000) ||
    (state === 1 && now - lastMessageAt >= 60000);
}
function deadline(value, auth, now = Date.now()) {
  const end = Date.parse(value), cap = Date.parse(auth.endsAt);
  if (auth.symbol !== 'BTCUSDT' || auth.paperOnly !== true || auth.publicDataOnly !== true || !Number.isFinite(cap) || !Number.isFinite(end) || end <= now || end > now + 7 * 86400000 || end > Math.min(cap, HARD_END)) throw Error('Invalid authorized shadow interval');
  return end;
}
function main() {
  if (process.argv.length !== 3) throw Error('Explicit bounded deadline required');
  const auth = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../config/local/btc-research-collection-authorization.json')));
  const end = deadline(process.argv[2], auth), dir = path.resolve(__dirname, '../reports/market-execution-shadow');
  fs.mkdirSync(dir, { recursive: true });
  const statusFile = path.join(dir, 'status.json'), book = new ShadowBook();
  let socket, ping, retry, stopping = false, connected = false, subscribed = false, lastMessageAt = 0, reconnects = 0, lastQuoteAt = 0, attemptStartedAt = 0;
  const write = row => {
    const now = Date.now(), file = path.join(dir, new Date(now).toISOString().slice(0, 10) + '.jsonl');
    const line = JSON.stringify({ symbol: 'BTCUSDT', market: 'spot', paperOnly: true, diagnosticOnly: true, ...row }) + '\n';
    if ((fs.existsSync(file) ? fs.statSync(file).size : 0) + Buffer.byteLength(line) > 128 * 1024 * 1024) throw Error('Shadow daily 128MiB cap reached; audit required');
    fs.appendFileSync(file, line);
  };
  const trades = new TradeMinutes(write);
  const event = (type, data = {}) => write({ type, at: Date.now(), ...data });
  function connect() {
    if (stopping || Date.now() >= end) return;
    attemptStartedAt = Date.now();
    book.reset(); trades.reset(attemptStartedAt); subscribed = false;
    socket = new WebSocket('wss://stream.bybit.com/v5/public/spot');
    socket.onopen = () => {
      connected = true; lastMessageAt = Date.now(); event('connected');
      socket.send(JSON.stringify({ op: 'subscribe', args: ['orderbook.50.BTCUSDT', 'publicTrade.BTCUSDT'] }));
      ping = setInterval(() => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op: 'ping' })); }, 20000);
    };
    socket.onmessage = e => {
      const now = Date.now();
      if (now >= end) { stop(); return; }
      lastMessageAt = now;
      try {
        const p = JSON.parse(String(e.data));
        if (p.op === 'subscribe') { subscribed = p.success === true; event('subscription', { success: subscribed }); if (!subscribed) socket.close(); }
        if (p.topic === 'orderbook.50.BTCUSDT' && !book.apply(p, now)) { event('book-reset-required'); socket.close(); }
        if (p.topic === 'publicTrade.BTCUSDT') for (const t of p.data || []) trades.add(t, now);
      } catch (error) { event('message-error', { message: error.message }); socket.close(); }
    };
    socket.onerror = () => event('socket-error');
    socket.onclose = () => {
      connected = false; subscribed = false; book.reset(); trades.reset(Date.now()); clearInterval(ping);
      event('disconnected'); if (!stopping) retry = setTimeout(connect, Math.min(60000, 5000 + ++reconnects * 1000));
    };
  }
  const timer = setInterval(() => {
    const now = Date.now();
    if (now >= end) { stop(); return; }
    trades.flush(now);
    if (now - lastQuoteAt >= 10000) { const sample = book.sample(now); if (sample) { write(sample); lastQuoteAt = now; } }
    fs.writeFileSync(statusFile, JSON.stringify({ at: new Date(now).toISOString(), pid: process.pid, symbol: 'BTCUSDT', paperOnly: true, diagnosticOnly: true, connected, subscribed, bookReady: book.ready,
      lastMessageAt: lastMessageAt ? new Date(lastMessageAt).toISOString() : null, lastQuoteAt: lastQuoteAt ? new Date(lastQuoteAt).toISOString() : null, reconnects, lateTradeEvents: trades.late, endsAt: new Date(end).toISOString() }));
    if (socket && socketTimedOut(socket.readyState, now, attemptStartedAt, lastMessageAt)) socket.close();
  }, 1000);
  process.on('uncaughtException', error => {
    stopping = true; clearInterval(timer); clearInterval(ping); clearTimeout(retry);
    try { fs.writeFileSync(statusFile, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, phase: 'failed', permanentError: true, attentionRequired: true, paperOnly: true, error: error.message })); } catch {}
    console.error(error.stack); process.exit(1);
  });
  function stop() {
    if (stopping) return; stopping = true; clearInterval(timer); clearInterval(ping); clearTimeout(retry);
    trades.flush(Date.now(), true); event('stopped'); fs.writeFileSync(statusFile, JSON.stringify({ at: new Date().toISOString(), phase: 'stopped', paperOnly: true, diagnosticOnly: true }));
    if (socket) socket.close();
  }
  process.on('SIGINT', stop); process.on('SIGTERM', stop); connect();
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { deadline, socketTimedOut, main };
