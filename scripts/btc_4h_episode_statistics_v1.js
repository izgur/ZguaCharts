'use strict';
const P = require('./btc_plan1_policy_v1');
function pairedIntervals(candidate, control, from = P.FROM, to = P.END) {
  P.range(from, to, false);
  const first = Math.floor(from / (7 * P.DAY)), last = Math.floor((to - 1) / (7 * P.DAY));
  function weeks(pnl) {
    const a = Array(last - first + 1).fill(0);
    for (const p of pnl) {
      if (!Number.isFinite(p.net) || p.time < from || p.time >= to) throw Error('Invalid weekly contribution');
      a[Math.floor(p.time / (7 * P.DAY)) - first] += p.net;
    }
    return a;
  }
  const c = weeks(candidate), b = weeks(control), samples = {absolute: [], control: [], incremental: []};
  let seed = 20261119;
  for (let r = 0; r < 10000; r++) {
    let cv = 0, bv = 0;
    for (let i = 0; i < c.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = seed % c.length; cv += c[j]; bv += b[j];
    }
    samples.absolute.push(cv / 100); samples.control.push(bv / 100); samples.incremental.push((cv - bv) / 100);
  }
  const alpha = .05 / 8;
  const bounds = values => {
    values.sort((a, b) => a - b);
    return {lowerPct: values[Math.floor(values.length * alpha)],
      upperPct: values[Math.min(values.length - 1, Math.floor(values.length * (1 - alpha)))]};
  };
  return {blocks: c.length, alpha, replicates: 10000, seed: 20261119,
    absolute: bounds(samples.absolute), control: bounds(samples.control), incremental: bounds(samples.incremental),
    note: 'Same sampled UTC exit weeks for both rules. Multi-week trades can retain dependence; adaptive prior selection and lifetime searches are not corrected.'};
}
function assess(rows, intervals) {
  return P.gates(rows, intervals.absolute, intervals.incremental);
}
module.exports = {pairedIntervals, assess};
