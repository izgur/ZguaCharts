const fs = require('fs'), path = require('path');
const HARD_END = Date.parse('2026-12-30T23:00:00Z');
function deadline(value, auth, now = Date.now()) {
  const end = Date.parse(value), cap = Date.parse(auth.endsAt);
  if (auth.symbol !== 'BTCUSDT' || auth.paperOnly !== true || auth.publicDataOnly !== true || auth.authorizesTrading !== false || auth.authorizesHoldoutEvaluation !== false || !Number.isFinite(cap) || !Number.isFinite(end) || end <= now || end > now + 7 * 86400000 || end > Math.min(cap, HARD_END)) throw Error('Invalid display collection deadline');
  return end;
}
function liquidation(row, receivedAt) {
  const eventTime = Number(row.T), quantityBTC = Number(row.v), bankruptcyPriceUSDT = Number(row.p);
  if (row.s !== 'BTCUSDT' || !['Buy', 'Sell'].includes(row.S) || !Number.isSafeInteger(eventTime) || Math.abs(eventTime - receivedAt) > 120000 || !Number.isFinite(quantityBTC) || quantityBTC <= 0 || !Number.isFinite(bankruptcyPriceUSDT) || bankruptcyPriceUSDT <= 0 || !Number.isFinite(quantityBTC * bankruptcyPriceUSDT)) return null;
  return { type: 'liquidation', eventTime, receivedAt, positionSide: row.S === 'Buy' ? 'long' : 'short',
    quantityBTC, bankruptcyPriceUSDT, referenceNotionalUSDT: quantityBTC * bankruptcyPriceUSDT };
}
class Coverage {
  constructor(write) { this.write = write; this.rows = new Map(); this.lastTick = null; }
  tick(now, usable) {
    const minute = Math.floor(now / 60000) * 60000;
    if (!this.rows.has(minute)) this.rows.set(minute, { minute, seconds: new Set(), interrupted: this.lastTick === null });
    if (this.lastTick !== null && now - this.lastTick > 2500) {
      for (const row of this.rows.values()) if (row.minute + 60000 >= this.lastTick) row.interrupted = true;
    }
    if (usable) this.rows.get(minute).seconds.add(Math.floor((now - minute) / 1000));
    else this.rows.get(minute).interrupted = true;
    this.lastTick = now;
    this.flush(now);
  }
  interrupt(now) {
    for (const row of this.rows.values()) if (row.minute + 60000 >= now) row.interrupted = true;
  }
  flush(now, force = false) {
    for (const [minute, row] of this.rows) {
      if (!force && minute + 65000 > now) continue;
      this.write({ type: 'coverage', minute, coveredSeconds: row.seconds.size,
        complete: !force && !row.interrupted && row.seconds.size === 60, at: now });
      this.rows.delete(minute);
    }
  }
}
function main() {
  if (process.argv.length !== 3) throw Error('Explicit deadline required');
  const root = path.resolve(__dirname, '..'), auth = JSON.parse(fs.readFileSync(path.join(root, 'config/local/btc-research-collection-authorization.json')));
  const end = deadline(process.argv[2], auth), dir = path.join(root, 'reports/market-liquidations-display');
  fs.mkdirSync(dir, { recursive: true });
  let socket, ping, retry, attemptAt = 0, lastMessage = 0, stopping = false, subscribed = false, reconnects = 0, eventCount = 0;
  function write(row) {
    const value = { symbol: 'BTCUSDT', source: 'bybit', market: 'linear', displayOnly: true, paperOnly: true, ...row };
    const stamp = row.receivedAt ?? row.at ?? Date.now(), file = path.join(dir, new Date(stamp).toISOString().slice(0, 10) + '.jsonl');
    const line = JSON.stringify(value) + '\n';
    if ((fs.existsSync(file) ? fs.statSync(file).size : 0) + Buffer.byteLength(line) > 16 * 1024 * 1024) throw Error('Liquidation display journal cap reached; audit required');
    fs.appendFileSync(file, line);
  }
  const coverage = new Coverage(write);
  function status(extra = {}) {
    fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ at: Date.now(), pid: process.pid, symbol: 'BTCUSDT', displayOnly: true, paperOnly: true,
      connected: socket?.readyState === WebSocket.OPEN, subscribed, lastMessageAt: lastMessage || null, reconnects, reportedEvents: eventCount, endsAt: end, ...extra }));
  }
  function connect() {
    if (stopping || Date.now() >= end) return;
    attemptAt = Date.now(); subscribed = false;
    socket = new WebSocket('wss://stream.bybit.com/v5/public/linear');
    socket.onopen = () => {
      if (stopping || Date.now() >= end) { stop(); return; }
      lastMessage = Date.now(); write({ type: 'connected', at: lastMessage });
      socket.send(JSON.stringify({ op: 'subscribe', args: ['allLiquidation.BTCUSDT'] }));
      ping = setInterval(() => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op: 'ping' })); }, 20000);
    };
    socket.onmessage = event => {
      const now = Date.now(); if (now >= end) { stop(); return; }
      lastMessage = now;
      let packet;
      try { packet = JSON.parse(String(event.data)); }
      catch { coverage.interrupt(now); write({ type: 'invalid-message', at: now }); socket.close(); return; }
      if (packet.op === 'subscribe') {
        subscribed = packet.success === true;
        if (!subscribed) { coverage.interrupt(now); write({ type: 'subscription-rejected', at: now }); socket.close(); }
      }
      if (packet.topic === 'allLiquidation.BTCUSDT') {
        if (!Array.isArray(packet.data)) { coverage.interrupt(now); socket.close(); return; }
        for (const item of packet.data) {
          const row = liquidation(item, now);
          if (row) { write(row); eventCount++; }
          else { coverage.interrupt(now); write({ type: 'invalid-event', at: now }); }
        }
      }
    };
    socket.onerror = () => { coverage.interrupt(Date.now()); };
    socket.onclose = () => {
      subscribed = false; clearInterval(ping); coverage.interrupt(Date.now());
      write({ type: 'disconnected', at: Date.now() });
      if (!stopping) retry = setTimeout(connect, Math.min(60000, 2000 + ++reconnects * 1000));
    };
  }
  let statusAt = 0;
  const timer = setInterval(() => {
    const now = Date.now(); if (now >= end) { stop(); return; }
    const usable = subscribed && socket?.readyState === WebSocket.OPEN && now - lastMessage < 45000;
    coverage.tick(now, usable);
    if (socket && ((socket.readyState === 0 && now - attemptAt >= 15000) || (socket.readyState === 1 && now - lastMessage >= 45000))) socket.close();
    if (now - statusAt >= 5000) { status(); statusAt = now; }
  }, 250);
  function stop() {
    if (stopping) return; stopping = true; clearInterval(timer); clearInterval(ping); clearTimeout(retry);
    coverage.flush(Date.now(), true); status({ phase: 'stopped' }); socket?.close();
  }
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  process.on('uncaughtException', error => {
    stopping = true; clearInterval(timer); clearInterval(ping); clearTimeout(retry);
    try { status({ phase: 'failed', permanentError: true, error: error.message }); } catch {}
    console.error(error.stack); process.exit(1);
  });
  connect();
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { liquidation, deadline, Coverage };
