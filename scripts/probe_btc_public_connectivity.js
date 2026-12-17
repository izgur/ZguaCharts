const fs = require('fs'), path = require('path'), dns = require('dns').promises;
async function probe() {
  const checks = {};
  try { checks.dns = { ok: true, family: (await dns.lookup('stream.bybit.com')).family }; } catch (e) { checks.dns = { ok: false, code: e.code }; }
  try {
    const started = Date.now(), r = await fetch('https://api.bybit.com/v5/market/time', { signal: AbortSignal.timeout(8000) });
    const body = await r.json(), received = Date.now(), serverTime = Number(body.time);
    checks.publicRest = { ok: r.ok && body.retCode === 0, status: r.status, roundTripMs: received - started,
      serverTimeMs: Number.isSafeInteger(serverTime) ? serverTime : null,
      approximateServerMinusLocalMs: Number.isSafeInteger(serverTime) ? serverTime - (started + received) / 2 : null,
      clockNote: 'Midpoint estimate includes network asymmetry and server processing; never used to rewrite timestamps or frozen joins.' };
  } catch (e) { checks.publicRest = { ok: false, code: e.cause?.code || e.name }; }
  checks.publicSpotWebsocket = await new Promise(resolve => {
    const socket = new WebSocket('wss://stream.bybit.com/v5/public/spot'); let done = false;
    const finish = x => { if (done) return; done = true; clearTimeout(timer); resolve(x); socket.close(); };
    const timer = setTimeout(() => finish({ ok: false, code: 'timeout' }), 8000);
    socket.onopen = () => finish({ ok: true }); socket.onerror = () => finish({ ok: false, code: 'connection-failed' });
    socket.onclose = () => finish({ ok: false, code: 'closed-before-open' });
  });
  return { at: new Date().toISOString(), symbol: 'BTCUSDT', paperOnly: true, diagnosticOnly: true, checks,
    note: 'Read-only DNS/public REST/public socket diagnostics; a successful probe does not prove uninterrupted feed delivery.' };
}
if (require.main === module) probe().then(r => {
  const dir = path.resolve(__dirname, '../reports/market-execution-shadow'); fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, 'connectivity-' + r.at.slice(0, 10) + '.jsonl'), JSON.stringify(r) + '\n'); console.log(JSON.stringify(r));
}).catch(e => { console.error(e.stack); process.exitCode = 1; });
module.exports = { probe };
