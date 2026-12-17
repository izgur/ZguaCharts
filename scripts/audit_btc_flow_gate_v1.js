const fs = require('fs'), path = require('path'), crypto = require('crypto');
const prospective = require('./btc_prospective_flow_v1'), diagnostic = require('./btc_prospective_diagnostics_v1');
const quality = require('./btc_spot_execution_quality'), edge = require('./btc_spot_flow_edge_audit');
const DIR = path.resolve(__dirname, '../reports/research-campaigns/btc-flow-gate-audit-v1');
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const read = p => JSON.parse(fs.readFileSync(p));
const once = (p, x) => fs.writeFileSync(p, JSON.stringify(x, null, 2), { flag: 'wx' });
function independentFeatures(minutes) {
  if (minutes.length !== 16) return null;
  const flow = minutes.slice(11), buy = flow.reduce((a, r) => a + r.buyNotional, 0), sell = flow.reduce((a, r) => a + r.sellNotional, 0);
  if (![buy, sell].every(Number.isFinite) || buy < 0 || sell < 0 || buy + sell <= 0) return null;
  const buyShare = buy / (buy + sell);
  return { takerImbalance: 2 * buyShare - 1, buyShare, buy, sell,
    depthImbalance: flow.reduce((a, r) => a + r.meanDepthImbalance, 0) / 5,
    priceMomentumBps: (minutes[15].close - minutes[1].open) / minutes[1].open * 10000 };
}
function distribution(values) {
  const a = values.filter(Number.isFinite).sort((a, b) => a - b), q = f => a.length ? a[Math.floor((a.length - 1) * f)] : null;
  return { count: a.length, minimum: q(0), median: q(.5), p90: q(.9), maximum: q(1) };
}
function audit(snapshot, plan) {
  diagnostic.checkSnapshot(snapshot, plan);
  const index = new Map(snapshot.assessment.rows.map(r => [r.minute, r]));
  return plan.timeframes.map(frame => {
    const step = frame.minutes * 60000, opportunities = [];
    for (let t = Math.ceil(snapshot.bounds.start / step) * step; t < snapshot.bounds.end; t += step) opportunities.push({ decisionTimeMs: t });
    const joins = quality.joinSpotExecutionOpportunities({ assessment: snapshot.assessment, opportunities,
      availabilityByMinuteMs: snapshot.availabilityByMinuteMs, windowMinutes: 16, lagMinutes: 1, maxAgeMs: 20 * 60000 });
    const values = []; let mismatches = 0, signedNotionalMismatches = 0;
    for (const j of joins) {
      if (!j.accepted || !index.has(j.decisionTimeMs)) continue;
      const independent = independentFeatures(j.minutes), original = edge.features(j.minutes);
      if (!independent || !original) continue;
      if (Object.keys(original).some(k => Math.abs(original[k] - independent[k]) > 1e-8)) mismatches++;
      for (const r of j.minutes.slice(-5)) if (Number.isFinite(r.signedNotional) && Math.abs(r.signedNotional - (r.buyNotional - r.sellNotional)) > Math.max(1e-6, (r.buyNotional + r.sellNotional) * 1e-12)) signedNotionalMismatches++;
      values.push(independent);
    }
    return { timeframe: frame.name, publicationAcceptedFeatureWindows: values.length, featureFormulaMismatches: mismatches,
      signedNotionalMismatchOccurrences: signedNotionalMismatches,
      imbalance: distribution(values.map(r => r.takerImbalance)), buyShare: distribution(values.map(r => r.buyShare)),
      fixedGatePassingWindows: values.filter(r => r.takerImbalance >= plan.thresholds.takerImbalance).length,
      requiredBuyShare: (plan.thresholds.takerImbalance + 1) / 2,
      note: 'Feature windows only, not mature trades. No alternate thresholds, return scoring or selection.' };
  });
}
function main() {
  if (process.argv.length > 2) throw Error('No arguments accepted');
  const plan = read(path.join(prospective.DIR, 'plan.json')); prospective.verify(plan);
  const name = fs.readdirSync(prospective.DIR).filter(n => /^development-(?:\d{4}-\d{2}-\d{2}|final)\.json$/.test(n)).sort().at(-1);
  if (!name) throw Error('No development snapshot');
  const key = name.slice(0, -5), report = prospective.verifySaved(key, plan);
  if (report.stage !== 'development') throw Error('Development only');
  const snapshot = read(path.join(prospective.DIR, key + '-input.json'));
  const sourceHash = hash(fs.readFileSync(__filename, 'utf8')), rows = audit(snapshot, plan);
  const output = { at: new Date().toISOString(), key, sourceHash, inputHash: report.inputHash, planHash: hash(plan),
    symbol: 'BTCUSDT', market: 'spot', paperOnly: true, diagnosticOnly: true, reservedHoldoutConsumed: false,
    rows, formulaVerified: rows.every(r => r.featureFormulaMismatches === 0 && r.signedNotionalMismatchOccurrences === 0),
    conclusion: 'A +0.5 signed imbalance requires 75% buy notional, not 50%. No unit/aggregation mismatch in accepted windows if formulaVerified=true. This does not establish collector completeness or raw trade-side correctness.',
    nextEvidence: 'Separate shadow collector records independent per-minute taker-notional totals and limited raw trade examples for prospective reconciliation; full historical raw trade reconstruction is unavailable.',
    costs: 'No strategy returns evaluated. Gross/assumed-Bybit-fee/net unavailable for this feature-only audit.',
    sources: ['https://bybit-exchange.github.io/docs/v5/websocket/public/trade', 'https://bybit-exchange.github.io/docs/v5/websocket/public/orderbook'] };
  fs.mkdirSync(DIR, { recursive: true }); const file = path.join(DIR, name);
  if (fs.existsSync(file)) {
    const saved = read(file);
    if (hash(saved) !== read(file + '.receipt.json').hash || saved.inputHash !== output.inputHash || saved.sourceHash !== sourceHash) throw Error('Audit changed; new version required');
    console.log(JSON.stringify({ phase: 'preserved', file })); return;
  }
  once(file, output); once(file + '.receipt.json', { hash: hash(output) }); console.log(JSON.stringify(output));
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { independentFeatures, distribution, audit, main };
