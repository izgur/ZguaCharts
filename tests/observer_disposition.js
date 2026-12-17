const assert = require('assert'), { decision } = require('../scripts/audit_observer_disposition');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { audit } = require('../scripts/audit_observer_disposition');
const base = { paperOnly: true, policy: { symbol: 'BTCUSDT' }, status: 'REJECTED', gate: { pass: false, failures: ['insufficient_trades'] } };
assert.equal(decision(base), 'retired_failed_development');
assert.equal(decision({ ...base, status: 'ACCEPTED', gate: { pass: true, failures: [] } }), 'manual_review_required');
assert.equal(decision({ ...base, gate: { pass: false, failures: [] } }), 'manual_review_required');
assert.throws(() => decision({ ...base, paperOnly: false }), /scope/);
assert.throws(() => decision({ ...base, policy: { symbol: 'ETHUSDT' } }), /scope/);
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'btc-observer-disposition-'));
const experiment = path.join(directory, 'fixture'); fs.mkdirSync(experiment);
function stage(name, value) {
  fs.writeFileSync(path.join(experiment, name + '.json'), JSON.stringify(value));
  fs.writeFileSync(path.join(experiment, name + '.receipt.json'), JSON.stringify({ hash: crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex') }));
}
stage('development', { ...base, dataset: 'same', summary: { returnPct: 0 } });
stage('research-observer', { dataset: 'same', paperOnly: true, start: 100 });
stage('ablation', { paperOnly: true, rows: [] });
assert.equal(audit('fixture', directory).decision, 'retired_failed_development');
fs.writeFileSync(path.join(experiment, 'observer-200.started.json'), '{}');
assert.equal(audit('fixture', directory).decision, 'manual_review_required');
fs.writeFileSync(path.join(experiment, 'development.json'), '{}');
assert.throws(() => audit('fixture', directory), /altered development receipt/);
console.log('Observer disposition: only explicit failed BTC paper development is retireable; passing/ambiguous records require review');
