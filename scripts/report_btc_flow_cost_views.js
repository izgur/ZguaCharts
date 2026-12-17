const fs = require('fs'), path = require('path'), crypto = require('crypto');
const edge = require('./btc_spot_flow_edge_audit'), costs = require('./btc_research_cost_views');
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function main() {
  const folder = path.resolve(__dirname, '../reports/research-campaigns/btc-spot-flow-followup-v1/checkpoints');
  const latest = fs.readdirSync(folder).filter(n => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().at(-1);
  if (!latest) throw Error('No completed checkpoint available');
  const date = latest.slice(0, 10), read = name => JSON.parse(fs.readFileSync(path.join(folder, name)));
  const report = read(latest), snapshot = read(date + '-input.json'), receipt = read(date + '-input.receipt.json');
  edge.verify(JSON.parse(fs.readFileSync(path.join(edge.DIR, 'plan.json'))));
  if (hash(snapshot) !== receipt.hash || report.inputHash !== receipt.hash) throw Error('Checkpoint snapshot changed');
  const index = new Map(snapshot.assessment.rows.map(r => [r.minute, r]));
  const built = edge.buildEpisodes(snapshot.assessment, snapshot.availabilityByMinuteMs, snapshot.asOfMs);
  const rows = [];
  for (const horizon of [15, 60]) for (const part of ['training', 'validation']) {
    const filtered = built.rows.filter(r => r.horizon === horizon && r.priceMomentumBps >= 0 && r.takerImbalance >= .5 && r.depthImbalance > 0 &&
      (part === 'training' ? r.exitTime < report.data.cutDay * 86400000 : r.entryTime >= report.data.cutDay * 86400000));
    let next = -Infinity;
    const selected = filtered.sort((a, b) => a.entryTime - b.entryTime).filter(r => { if (r.entryTime < next) return false; next = r.exitTime; return true; });
    rows.push({ horizonMinutes: horizon, part, ...costs.summarize(selected.map(r => ({ ...r, ...costs.spotViews(index.get(r.entryTime).open, index.get(r.exitTime).open) }))) });
  }
  const output = path.resolve(__dirname, `../reports/research-campaigns/spot-cost-views-${date}.json`);
  const result = { at: new Date().toISOString(), symbol: 'BTCUSDT', market: 'spot', paperOnly: true, inputHash: receipt.hash,
    note: 'Same frozen checkpoint cohort; repeated descriptive split, not independent validation. Means in bps per episode, not account returns. Gross excludes all costs; fees-only uses 0.1% per side; net adds assumed 2bps slippage per side; EU sensitivity 0.25%.',
    accountFeesVerified: false, sources: costs.SOURCES, rows, reservedHoldoutConsumed: false };
  if (fs.existsSync(output)) { console.log('Existing cost-view report preserved: ' + output); return; }
  fs.writeFileSync(output, JSON.stringify(result, null, 2), { flag: 'wx' }); console.log(JSON.stringify(result));
}
if (require.main === module) main();
