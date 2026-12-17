'use strict';
const P = require('./btc_plan1_policy_v1');
function paired(candidate, control) {
  const first = Math.floor(P.FROM / (7 * P.DAY)), last = Math.floor((P.END - 1) / (7 * P.DAY));
  function weeks(rows) { const a = Array(last - first + 1).fill(0); for (const r of rows) {
    if (!Number.isFinite(r.net) || r.time < P.FROM || r.time >= P.END) throw Error('Forbidden weekly contribution');
    a[Math.floor(r.time / (7 * P.DAY)) - first] += r.net;
  } return a; }
  const a = weeks(candidate), b = weeks(control), abs = [], excess = []; let seed = 20261124;
  for (let k = 0; k < 10000; k++) { let av = 0, bv = 0;
    for (let i = 0; i < a.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; const j = seed % a.length; av += a[j]; bv += b[j]; }
    abs.push(av / 100); excess.push((av - bv) / 100);
  }
  const alpha = .05 / 40, bounds = rows => { rows.sort((x, y) => x - y); return {lowerPct: rows[Math.floor(rows.length * alpha)], upperPct: rows[Math.floor(rows.length * (1 - alpha))]}; };
  return {alpha, blocks: a.length, replicates: 10000, seed: 20261124, absolute: bounds(abs), incremental: bounds(excess),
    note: 'Paired exit-week development screen; not lifetime multiplicity correction, independent validation or removal of long-trade dependence.'};
}
function assess(rows, intervals) {
  const gate = P.gates(rows, intervals.absolute, intervals.incremental);
  return {...gate, failures: gate.failures.map(s => s === 'no_incremental_compression_evidence' ? 'no_incremental_pilot_evidence' : s)};
}
module.exports = {paired, assess};
