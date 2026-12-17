const assert = require('assert'), fs = require('fs'), vm = require('vm');
const { socketTimedOut } = require('../scripts/collect_btc_execution_shadow_v1');
const base = Date.parse('2026-11-10T12:00:00Z');
assert(!socketTimedOut(0, base + 1000, base, 0));
assert(socketTimedOut(0, base + 15000, base, 0));
assert(!socketTimedOut(1, base + 59999, base, base));
assert(socketTimedOut(1, base + 60000, base, base));
assert(!socketTimedOut(2, base + 999999, base, 0));
assert(!socketTimedOut(3, base + 999999, base, 0));
let now = base;
class Clock extends Date { static now() { return now; } }
const sockets = [], intervals = new Map(), timeouts = new Map(), writes = [];
let nextId = 1;
class Socket {
  static OPEN = 1;
  constructor() { this.readyState = 0; this.closes = 0; sockets.push(this); }
  send() {}
  close() { this.closes++; this.readyState = 3; this.onclose?.(); }
}
const fakeFs = {
  readFileSync: () => JSON.stringify({ symbol: 'BTCUSDT', paperOnly: true, publicDataOnly: true, endsAt: '2026-12-30T23:00:00Z' }),
  mkdirSync() {}, existsSync: () => false,
  appendFileSync: (file, line) => writes.push(JSON.parse(line)), writeFileSync() {}
};
const context = { module: { exports: {} }, require: name => {
  if (name === 'fs') return fakeFs;
  if (name === 'path') return require('path');
  if (name === './btc_shadow_book_v1') return require('../scripts/btc_shadow_book_v1');
  throw Error('Unexpected module');
}, __dirname: require('path').resolve(__dirname, '../scripts'), Date: Clock, WebSocket: Socket, Buffer,
  process: { argv: ['node', 'fixture', '2026-11-11T00:00:00Z'], on() {}, pid: 0 },
  setInterval: fn => { const id = nextId++; intervals.set(id, fn); return id; },
  clearInterval: id => intervals.delete(id),
  setTimeout: fn => { const id = nextId++; timeouts.set(id, fn); return id; },
  clearTimeout: id => timeouts.delete(id), console };
vm.runInNewContext(fs.readFileSync(require.resolve('../scripts/collect_btc_execution_shadow_v1'), 'utf8'), context);
context.module.exports.main();
const watchdog = [...intervals.values()][0];
now += 1000; watchdog(); assert.strictEqual(sockets[0].closes, 0);
now = base + 15000; watchdog(); assert.strictEqual(sockets[0].closes, 1);
const retry = [...timeouts.values()][0]; timeouts.clear();
now += 6000; retry();
now += 1000; watchdog(); assert.strictEqual(sockets[1].closes, 0);
sockets[1].readyState = 1; sockets[1].onopen();
now += 59000; watchdog(); assert.strictEqual(sockets[1].closes, 0);
now += 1000; watchdog(); assert.strictEqual(sockets[1].closes, 1);
assert(writes.some(r => r.type === 'connected'));
assert.strictEqual(sockets.length, 2);
now = Date.parse('2026-11-11T00:00:00Z');
sockets[1].onmessage({ data: JSON.stringify({ op: 'subscribe', success: true }) });
assert(writes.some(r => r.type === 'stopped'));
assert(!writes.some(r => r.type === 'subscription'));
assert.strictEqual(intervals.size, 0);
assert.strictEqual(timeouts.size, 0);
console.log('Shadow reconnect: handshake grace, timeout, retry and stale-open recovery passed in isolated fixtures');
