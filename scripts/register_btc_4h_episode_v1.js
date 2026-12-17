'use strict';
const fs = require('node:fs'), path = require('node:path');
const P = require('./btc_plan1_policy_v1');
const R = require('./btc_4h_episode_rules_v1');
const ROOT = path.resolve(__dirname, '..');
const OLD = path.join(ROOT, 'reports/research-campaigns/btc-plan1-4h-v1');
const DIR = path.join(ROOT, 'reports/research-campaigns/btc-4h-episode-v1');
function main() {
  if (process.env.ZGUA_LOCAL_ONLY !== '1' || process.argv.length !== 2) throw Error('Local-only registration, no arguments');
  const parent = P.verified(OLD, 'plan.json'), completed = P.verified(OLD, 'completion.json');
  const results = P.verified(OLD, 'results.json');
  if (completed.planHash !== P.objectHash(parent)) throw Error('Parent completion mismatch');
  for (const [file, hash] of Object.entries(parent.sources)) {
    if (P.hash(fs.readFileSync(path.join(ROOT, file))) !== hash) throw Error('Parent source changed');
  }
  for (const [file, hash] of Object.entries(completed.files)) {
    if (P.hash(fs.readFileSync(path.join(OLD, file))) !== hash) throw Error('Completed parent output changed');
  }
  const inputFile = 'reports/research-campaigns/btc-fixed-history-v1/4h/input.json';
  if (parent.inputFile.replace(/\\/g, '/') !== inputFile) throw Error('Input allowlist mismatch');
  if (!/^[a-f0-9]{64}$/.test(parent.inputHash)) throw Error('Missing receipt-verified parent input pin');
  const files = ['scripts/register_btc_4h_episode_v1.js', 'scripts/btc_4h_episode_rules_v1.js',
    'tests/btc_4h_episode_v1.js', 'docs/btc-4h-episode-v1.md',
    'scripts/btc_plan1_policy_v1.js', 'scripts/btc_plan1_rules_v1.js'];
  const sources = Object.fromEntries(files.map(file => [file, P.hash(fs.readFileSync(path.join(ROOT, file)))]));
  const identity = {version: 'btc-4h-episode-v1', sources, parentPlanHash: P.objectHash(parent),
    parentCompletionHash: P.objectHash(completed), parentResultsHash: P.objectHash(results),
    inputFile, inputHash: parent.inputHash, from: P.FROM, to: P.END,
    specifications: [R.CONTROL, R.CANDIDATE], scenarios: P.SCENARIOS,
    maximumMarketCells: 8, status: 'registered-not-scored', paperOnly: true,
    symbol: 'BTCUSDT', timeframe: '4h', market: 'spot',
    admissionRequired: true, promotionAllowed: false, validationAccessAllowed: false};
  fs.mkdirSync(DIR, {recursive: true});
  if (fs.existsSync(path.join(DIR, 'registration.json'))) {
    const old = P.verified(DIR, 'registration.json');
    if (old.identityHash !== P.objectHash(identity) || P.objectHash(old.identity) !== old.identityHash) throw Error('Registration changed');
    console.log('BTC 4h episode registration preserved; not scored'); return;
  }
  P.writeOnce(DIR, 'registration.json', {at: new Date().toISOString(), identityHash: P.objectHash(identity), identity});
  console.log('BTC 4h episode registered; not scored');
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
