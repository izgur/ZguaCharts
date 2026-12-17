const assert = require('assert'), fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const root = path.resolve(__dirname, '..');
for (const [script, runtime] of [['start-btc15m-research.ps1', 'btc15m-research-watch-runtime.json'], ['start-btc-timeframes.ps1', 'btc-timeframes-watch-runtime.json'], ['start-btc-revision.ps1', 'btc-revision-watch-runtime.json']]) {
  const file = path.join(root, 'config/local', runtime), before = fs.readFileSync(file, 'utf8');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'scripts', script)], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /retired_failed_development/);
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'Launcher changed saved identity despite retirement');
}
console.log('All three legacy launchers deny retired observers without changing runtime identities');
