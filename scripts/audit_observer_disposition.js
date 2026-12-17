const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { lastRecord } = require('./research_observer_guard');
const BASE = path.resolve(__dirname, '../reports/research-campaigns');
const EXPERIMENTS = ['btc15m-priceaction-v2', 'btc-1h-priceaction-v1', 'btc-4h-priceaction-v1', 'btc-1h-priceaction-v2', 'btc-4h-priceaction-v2'];
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fileHash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file));
function decision(development) {
  if (development.paperOnly !== true || development.policy?.symbol !== 'BTCUSDT') throw Error('Incompatible research scope');
  if (development.status === 'REJECTED' && development.gate?.pass === false && Array.isArray(development.gate.failures) && development.gate.failures.length) return 'retired_failed_development';
  return 'manual_review_required';
}
function audit(name, base = BASE) {
  const dir = path.join(base, name), records = {};
  for (const stage of ['development', 'ablation', 'research-observer']) {
    const file = path.join(dir, stage + '.json'), value = read(file);
    if (hash(value) !== read(path.join(dir, stage + '.receipt.json')).hash) throw Error(name + ': altered ' + stage + ' receipt');
    if (value.paperOnly !== true) throw Error(name + ': stage not paper-only');
    records[stage] = value;
  }
  const development = records.development, observer = records['research-observer'];
  if (development.dataset !== observer.dataset) throw Error(name + ': observer/development dataset mismatch');
  const ledger = lastRecord(path.join(dir, 'research-observer-ledger.jsonl'));
  const orphan = fs.readdirSync(dir).map(n => /^observer-(\d+)\.started\.json$/.exec(n)).filter(Boolean).some(m => !ledger || +m[1] > ledger.to);
  const stageConsumed = fs.readdirSync(dir).filter(n => /^(validation|holdout)(?:\.started)?\.json$/.test(n));
  const resolution = orphan || stageConsumed.length ? 'manual_review_required' : decision(development);
  return { experiment: name, symbol: 'BTCUSDT', paperOnly: true, decision: resolution,
    failedGates: development.gate.failures, historicalLabel: 'Saved development outcome only; no new coverage verification or independent performance claim',
    developmentHash: hash(development), developmentFileSha256: fileHash(path.join(dir, 'development.json')),
    observerFileSha256: fileHash(path.join(dir, 'research-observer.json')), observerStart: observer.start,
    lastObservationTo: ledger?.to ?? null, unfinishedObservation: orphan, reservedStageFiles: stageConsumed,
    costs: { market: development.policy.instrument, assumedFeePctPerSide: development.policy.feePct, assumedSlippagePctPerSide: development.policy.slippagePct, accountVerified: false },
    performance: { grossReturnPct: null, netReturnPct: development.summary?.returnPct ?? null,
      note: 'Gross cannot be reconstructed from aggregate saved net metrics; not estimated by adding fixed fees. No new performance replay authorized by this audit.' },
    reason: resolution === 'retired_failed_development' ? 'Failed frozen development gates; no justified independent-validation/promotion path. Repeated control simulation is redundant with the active prospective comparison.' : 'Preserve files and require manual audit before restart',
    replacement: 'btc-prospective-flow-v1', candidatesReset: false, reservedHoldoutConsumed: false };
}
function main(args = process.argv.slice(2)) {
  if (args.length > 1 || args.length && args[0] !== '--retire') throw Error('Usage: node scripts/audit_observer_disposition.js [--retire]');
  const rows = EXPERIMENTS.map(name => audit(name));
  if (args[0] === '--retire') {
    if (rows.some(r => r.decision !== 'retired_failed_development')) throw Error('One or more observers require manual review; no dispositions written');
    for (const row of rows) {
      const file = path.join(BASE, row.experiment, 'observer-disposition.json');
      if (fs.existsSync(file)) {
        const saved = read(file);
        if (saved.decision !== row.decision || saved.developmentFileSha256 !== row.developmentFileSha256 || saved.observerFileSha256 !== row.observerFileSha256) throw Error('Existing disposition differs; review required');
      }
    }
    for (const row of rows) {
      const file = path.join(BASE, row.experiment, 'observer-disposition.json');
      if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...row }, null, 2), { flag: 'wx' });
    }
  }
  const report = { at: new Date().toISOString(), paperOnly: true, symbol: 'BTCUSDT', mode: args[0] === '--retire' ? 'dispositions-recorded' : 'audit-only', rows };
  const file = path.join(BASE, 'observer-disposition-audit-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json');
  fs.writeFileSync(file, JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ file, mode: report.mode, decisions: rows.map(r => ({ experiment: r.experiment, decision: r.decision, failedGates: r.failedGates })) }));
}
if (require.main === module) main();
module.exports = { decision, audit, main };
