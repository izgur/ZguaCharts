const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { EventFlow, denseTargets } = require('./btc_event_flow_measurement_v1');
const protocol = require('./btc_event_flow_protocol_v1');
function main() {
  if (process.argv.length !== 3) throw Error('Explicit interval end required');
  const plan = protocol.readPlan(); protocol.verify(plan);
  const now = Date.now(), end = Date.parse(process.argv[2]);
  const auth = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../config/local/btc-research-collection-authorization.json')));
  if (auth.symbol !== 'BTCUSDT' || auth.paperOnly !== true || auth.publicDataOnly !== true || !Number.isFinite(end) || end <= now || end > now + 7 * 86400000 || end > Math.min(Date.parse(auth.endsAt), plan.collectionEnd)) throw Error('Invalid OFI collection interval');
  const dir = protocol.DATA; fs.mkdirSync(dir, { recursive: true });
  const statusFile = path.join(dir, 'status.json');
  let socket, retry, ping, stopping = false, connected = false, subscribed = false, lastMessageAt = 0, reconnects = 0, lastHeartbeat = 0, lastStatus = 0, lastAnchor = -Infinity;
  const captured = new Set();
  function append(row) {
    const date = new Date(row.minute ?? row.at ?? Date.now()).toISOString().slice(0, 10), file = path.join(dir, date + '.jsonl');
    const value = { symbol: 'BTCUSDT', market: 'spot', paperOnly: true, protocolHash: protocol.hash(plan), ...row };
    const line = JSON.stringify(value);
    if ((fs.existsSync(file) ? fs.statSync(file).size : 0) + Buffer.byteLength(line) + 1 > 64 * 1024 * 1024) throw Error('OFI 64MiB daily cap exceeded; audit required');
    fs.appendFileSync(file, line + '\n');
    if (row.type === 'minute') fs.appendFileSync(path.join(dir, 'receipts-' + date + '.jsonl'), JSON.stringify({ minute: row.minute, availableAt: Date.now(), hash: crypto.createHash('sha256').update(line).digest('hex') }) + '\n');
  }
  const flow = new EventFlow(append);
  const event = (type, extra = {}) => append({ type, at: Date.now(), ...extra });
  function connect() {
    if (stopping || Date.now() >= end) return;
    flow.reset(Date.now()); socket = new WebSocket('wss://stream.bybit.com/v5/public/spot');
    socket.onopen = () => {
      connected = true; lastMessageAt = Date.now(); event('connected');
      socket.send(JSON.stringify({ op: 'subscribe', args: ['orderbook.50.BTCUSDT', 'publicTrade.BTCUSDT'] }));
      ping = setInterval(() => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op: 'ping' })); }, 20000);
    };
    socket.onmessage = e => {
      const time = Date.now(); lastMessageAt = time;
      if (time >= end) { stop(); return; }
      try {
        const p = JSON.parse(String(e.data));
        if (p.op === 'subscribe') { subscribed = p.success === true; event('subscription', { success: subscribed }); if (!subscribed) socket.close(); }
        if (p.topic === 'orderbook.50.BTCUSDT' && !flow.update(p, time)) { event('book-reset-required'); socket.close(); }
        if (p.topic === 'publicTrade.BTCUSDT') for (const t of p.data || []) flow.trade(t, time);
      } catch (error) { event('message-error', { message: error.message }); flow.reset(time); socket.close(); }
    };
    socket.onerror = () => event('socket-error');
    socket.onclose = () => { connected = false; subscribed = false; flow.reset(Date.now()); clearInterval(ping); event('disconnected'); if (!stopping) retry = setTimeout(connect, Math.min(60000, 5000 + ++reconnects * 1000)); };
  }
  const timer = setInterval(() => {
    const time = Date.now(); if (time >= end) { stop(); return; }
    if (time - lastHeartbeat >= 1000) { flow.heartbeat(time); flow.flush(time); lastHeartbeat = time; }
    for (const target of denseTargets(time)) {
      if (target.anchor !== lastAnchor) { captured.clear(); lastAnchor = target.anchor; }
      if (captured.has(target.offset)) continue; captured.add(target.offset);
      const sample = flow.book.sample(time);
      if (sample && time - sample.receivedAt <= 1000) append({ ...sample, type: 'dense-quote', anchor: target.anchor, requestedOffsetMs: target.offset,
        actualOffsetMs: time - target.anchor, schedulerDelayMs: time - target.target, publishedAt: Date.now() });
      else event('dense-sample-unavailable', { anchor: target.anchor, offset: target.offset });
    }
    if (time - lastStatus >= 10000) {
      fs.writeFileSync(statusFile, JSON.stringify({ at: new Date(time).toISOString(), pid: process.pid, paperOnly: true, symbol: 'BTCUSDT', market: 'spot', connected, subscribed, bookReady: flow.book.ready,
        lastMessageAt: lastMessageAt ? new Date(lastMessageAt).toISOString() : null, reconnects, endsAt: new Date(end).toISOString(), protocolHash: protocol.hash(plan) })); lastStatus = time;
      if (socket && time - lastMessageAt > 60000) socket.close();
    }
  }, 25);
  function stop() { if (stopping) return; stopping = true; clearInterval(timer); clearInterval(ping); clearTimeout(retry); flow.flush(Date.now(), true); event('stopped'); if (socket) socket.close(); }
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  process.on('uncaughtException', error => {
    stopping = true; clearInterval(timer); clearInterval(ping); clearTimeout(retry);
    try { fs.writeFileSync(statusFile, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, paperOnly: true, phase: 'failed', permanentError: true, error: error.message })); } catch {}
    console.error(error.stack); process.exit(1);
  });
  connect();
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { main };
