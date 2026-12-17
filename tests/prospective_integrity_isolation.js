const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), crypto = require('crypto');
const { createRequire } = require('module');
const prospective = require('../scripts/btc_prospective_flow_v1');
const file = path.resolve(__dirname, '../scripts/btc_prospective_flow_v1.js');
const plan = JSON.parse(fs.readFileSync(path.join(prospective.DIR, 'plan.json')));
prospective.verify(plan);
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'btc-prospective-integrity-'));
const saved = path.join(root, 'saved'); fs.mkdirSync(saved);
const input = { fixture: true }, report = { inputHash: hash(input), planHash: hash(plan), paperOnly: true, reservedHoldoutConsumed: false };
const put = (f, x) => fs.writeFileSync(path.join(saved, f), JSON.stringify(x));
function reset() { put('development-final.json', report); put('development-final.json.receipt.json', { hash: hash(report) }); put('development-final-input.json', input); put('development-final-input.receipt.json', { hash: hash(input) }); }
reset(); assert.deepEqual(prospective.verifySaved('development-final', plan, saved), report);
put('development-final-input.json', { corrupted: true });
assert.throws(() => prospective.verifySaved('development-final', plan, saved), /integrity/);
reset(); put('development-final.json.receipt.json', { hash: 'corrupt' });
assert.throws(() => prospective.verifySaved('development-final', plan, saved), /integrity/);
reset(); const unsafe = { ...report, paperOnly: false }; put('development-final.json', unsafe); put('development-final.json.receipt.json', { hash: hash(unsafe) });
assert.throws(() => prospective.verifySaved('development-final', plan, saved), /integrity/);
const isolated = path.join(root, 'campaign'); fs.mkdirSync(isolated);
fs.writeFileSync(path.join(isolated, 'plan.json'), JSON.stringify(plan));
fs.writeFileSync(path.join(isolated, 'plan.receipt.json'), JSON.stringify({ hash: hash(plan) }));
function redirected(p) { return typeof p === 'string' && (p === prospective.DIR || p.startsWith(prospective.DIR + path.sep)) ? path.join(isolated, path.relative(prospective.DIR, p)) : p; }
const proxy = { ...fs };
for (const method of ['readFileSync', 'writeFileSync', 'existsSync', 'readdirSync', 'mkdirSync', 'unlinkSync']) proxy[method] = (p, ...args) => {
  const target = redirected(p);
  if (['writeFileSync', 'mkdirSync', 'unlinkSync'].includes(method) && !(target === isolated || target.startsWith(isolated + path.sep))) throw Error('Fixture attempted a real write');
  return fs[method](target, ...args);
};
let release, readCount = 0;
const pending = new Promise((resolve, reject) => { release = reject; });
const requireReal = createRequire(file), quality = requireReal('./btc_spot_execution_quality');
const requireFixture = name => name === 'fs' ? proxy : name === './btc_spot_execution_quality' ? { ...quality, readSpotExecutionAudit: () => { readCount++; return pending; } } : requireReal(name);
const fixed = Date.parse('2026-11-03T12:00:00Z');
class Clock extends Date { constructor(...args) { super(...(args.length ? args : [fixed])); } static now() { return fixed; } }
const moduleFixture = { exports: {} };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), { require: requireFixture, module: moduleFixture, __dirname: path.dirname(file), __filename: file, Date: Clock,
  process: { pid: 123456, argv: ['node', file] }, console: { log() {}, error() {} } }, { filename: file });
async function main() {
  const worker = moduleFixture.exports.main, lock = path.join(isolated, 'worker.lock');
  const first = worker(['--checkpoint']);
  const originalLock = fs.readFileSync(lock, 'utf8');
  await assert.rejects(worker(['--checkpoint']), e => e.code === 'EEXIST');
  assert.equal(fs.readFileSync(lock, 'utf8'), originalLock);
  assert.equal(readCount, 1);
  release(Error('fixture interruption')); await assert.rejects(first, /fixture interruption/);
  assert(!fs.existsSync(lock));
  assert(fs.existsSync(path.join(isolated, 'development-2026-11-03.started.json')));
  await assert.rejects(worker(['--checkpoint']), /Interrupted stage/);
  assert.equal(readCount, 1, 'Interrupted attempt must not silently reread data');
  await assert.rejects(worker(['--validate']), /Validation remains locked/);
  assert(!fs.existsSync(path.join(isolated, 'validation.started.json')));
  assert(!fs.existsSync(lock));
  prospective.verify(plan);
  console.log('Frozen runner isolated tests: corrupt snapshots/receipts, unsafe scope, concurrent workers, preserved owner lock, interrupted attempts and early validation rejection passed');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
