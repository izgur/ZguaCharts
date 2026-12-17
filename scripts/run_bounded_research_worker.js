const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..'), HARD_END = Date.parse('2026-12-30T23:00:00Z');
function command(role) {
  if (role === 'linear') return ['scripts/collect_trade_flow.js', 'reports/market-flow', '168'];
  if (role === 'paper') return ['cli/paper_multi.js', 'watch', '--iterations', '2016', '--interval-minutes', '5', '--log', 'reports/paper-multi/watchdog-rs-shortlist-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '.jsonl'];
  throw Error('Unknown bounded worker role');
}
function validate(role, value, auth, now = Date.now()) {
  command(role); const end = Date.parse(value), cap = Date.parse(auth.endsAt);
  if (auth.symbol !== 'BTCUSDT' || auth.paperOnly !== true || auth.publicDataOnly !== true || !Number.isFinite(end) || !Number.isFinite(cap) || end <= now || end > now + 7 * 86400000 || end > Math.min(cap, HARD_END)) throw Error('Invalid bounded worker authorization');
  return end;
}
function supervise(role, end, io) {
  let finished = false, deadlineReached = false;
  const child = io.spawn(process.execPath, command(role), { cwd: ROOT, windowsHide: true, stdio: 'inherit', env: { ...process.env, ZGUA_LOCAL_ONLY: '1' } });
  const health = (phase, extra = {}) => io.write({ at: new Date(io.now()).toISOString(), pid: process.pid, childPid: child.pid, role, paperOnly: true, endsAt: new Date(end).toISOString(), phase, ...extra });
  health('running');
  const timer = io.timer(() => {
    if (finished) return; deadlineReached = true; health('deadline-stopping'); child.kill('SIGTERM');
  }, Math.max(1, end - io.now() - 1000));
  const hard = io.timer(() => { if (!finished) child.kill('SIGKILL'); }, Math.max(1, end - io.now()));
  child.once('error', error => {
    if (finished) return; finished = true; io.clear(timer); io.clear(hard);
    health('failed', { permanentError: true, attentionRequired: true, error: error.message }); io.finish(1);
  });
  child.once('exit', (code, signal) => {
    if (finished) return; finished = true; io.clear(timer); io.clear(hard);
    const okay = deadlineReached || code === 0;
    health(okay ? 'complete' : 'failed', { code, signal, deadlineReached, permanentError: !okay, attentionRequired: !okay }); io.finish(okay ? 0 : 1);
  });
  return child;
}
function main() {
  if (process.argv.length !== 4) throw Error('Role and explicit end required');
  const role = process.argv[2], auth = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/local/btc-research-collection-authorization.json')));
  const end = validate(role, process.argv[3], auth);
  const file = path.join(ROOT, 'config/local/bounded-' + role + '-health.json');
  supervise(role, end, { spawn, now: Date.now, timer: setTimeout, clear: clearTimeout,
    write: value => { const tmp = file + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(value, null, 2)); fs.renameSync(tmp, file); },
    finish: code => { process.exitCode = code; } });
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { command, validate, supervise };
