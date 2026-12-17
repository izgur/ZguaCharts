'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {SPECS, median} = require('./btc_plan1_rules_v1');
const FROM = Date.parse('2022-01-01T00:00:00Z') / 1000;
const END = Date.parse('2025-10-06T00:00:00Z') / 1000;
const WARMUP = 600 * 14400, DAY = 86400;
const hash = raw => crypto.createHash('sha256').update(raw).digest('hex');
const objectHash = x => hash(JSON.stringify(x));
const SCENARIOS = Object.freeze([
  {id: 'base', feePct: .1, slipPct: .02, delay: 0},
  {id: 'double-cost', feePct: .2, slipPct: .04, delay: 0},
  {id: 'delay-4h', feePct: .1, slipPct: .02, delay: 1},
  {id: 'eu-fee-sensitivity', feePct: .25, slipPct: .02, delay: 0}
].map(Object.freeze));
function range(from, to, warmup = true) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from % 14400 || to % 14400 ||
      from < (warmup ? FROM - WARMUP : FROM) || to > END || from >= to) throw Error('Plan1 data firewall: forbidden range');
}
function checkInput(input, protocol) {
  range(input.signals[0]?.time, input.to);
  if (input.from !== FROM || input.to !== END || input.paperOnly !== true ||
      input.provenance?.symbol !== 'BTCUSDT' || input.provenance?.source !== 'bybit_spot') throw Error('Plan1 unsafe input scope');
  protocol.validateBars(input.execution, 300, FROM - WARMUP, END);
  protocol.validateBars(input.signals, 14400, FROM - WARMUP, END);
  const aggregate = protocol.aggregate(input.execution, 14400);
  for (let i = 0; i < aggregate.length; i++) for (const k of ['time', 'open', 'high', 'low', 'close', 'volume']) {
    if (Math.abs(aggregate[i][k] - input.signals[i][k]) > Math.max(1e-8, Math.abs(aggregate[i][k]) * 1e-8)) throw Error('Plan1 aggregation disagreement');
  }
}
function writeOnce(dir, name, value) {
  const raw = JSON.stringify(value, null, 2), file = path.join(dir, name);
  fs.writeFileSync(file, raw, {flag: 'wx'});
  fs.writeFileSync(file + '.receipt.json', JSON.stringify({sha256: hash(raw)}), {flag: 'wx'});
  return value;
}
function verified(dir, name) {
  const raw = fs.readFileSync(path.join(dir, name)), receipt = JSON.parse(fs.readFileSync(path.join(dir, name + '.receipt.json')));
  if (receipt.sha256 !== hash(raw)) throw Error('Plan1 corrupt receipt: ' + name);
  return JSON.parse(raw);
}
function cell(dir, name, identity, run) {
  const file = path.join(dir, name), attempt = file + '.attempt.json';
  if (fs.existsSync(file)) {
    const result = verified(dir, name);
    if (!fs.existsSync(attempt) || JSON.parse(fs.readFileSync(attempt)).identity !== identity || result.identity !== identity) throw Error('Plan1 changed cell identity');
    return result;
  }
  if (fs.existsSync(attempt) || fs.existsSync(file + '.receipt.json')) throw Error('Plan1 interrupted cell; audit required');
  fs.writeFileSync(attempt, JSON.stringify({at: new Date().toISOString(), identity}), {flag: 'wx'});
  return writeOnce(dir, name, {identity, ...run()});
}
function lock(dir, fn) {
  const file = path.join(dir, 'worker.lock'), token = crypto.randomUUID();
  fs.writeFileSync(file, JSON.stringify({pid: process.pid, token, at: new Date().toISOString()}), {flag: 'wx'});
  try { return fn(); } finally {
    if (JSON.parse(fs.readFileSync(file)).token !== token) throw Error('Plan1 worker lock ownership changed');
    fs.unlinkSync(file);
  }
}
function metrics(result, from, to) {
  const trades = result.tradeList;
  const total = key => trades.reduce((s, t) => s + t[key], 0);
  const gross = total('grossPnl'), fees = total('feePaid'), slippage = total('slippagePaid'), net = total('netPnl');
  if (![gross, fees, slippage, net].every(Number.isFinite) || Math.abs(gross - fees - slippage - net) > .1 ||
      Math.abs(10000 + net - result.equityCurve.at(-1).equity) > .03) throw Error('Plan1 accounting mismatch');
  if (trades.some(t => t.entrySignalTime < from || t.entryFillTime <= t.entrySignalTime || t.exitFillTime < t.entryFillTime || t.exitFillTime >= to)) throw Error('Plan1 fill chronology mismatch');
  const curve = [...result.equityCurve, ...result.researchRiskCurve].filter(p => p.time >= from).sort((a, b) => a.time - b.time || a.equity - b.equity);
  let peak = 10000, dd = 0;
  for (const p of curve) {
    if (!(p.equity > 0) || !Number.isFinite(p.equity)) throw Error('Plan1 insolvent equity');
    peak = Math.max(peak, p.equity); dd = Math.max(dd, 100 * (peak - p.equity) / peak);
  }
  const wins = trades.reduce((s, t) => s + Math.max(0, t.netPnl), 0), losses = trades.reduce((s, t) => s + Math.max(0, -t.netPnl), 0);
  const daily = new Map();
  for (const point of result.equityCurve.filter(p => p.time >= from)) daily.set(Math.floor(point.time / DAY), point.equity);
  return {trades: trades.length, grossPct: trades.length ? gross / 100 : null, feesOnlyPct: trades.length ? (gross - fees) / 100 : null,
    netPct: trades.length ? net / 100 : null, feesCurrency: fees, slippageCurrency: slippage, endingCash: 10000 + net,
    drawdownPct: dd, profitFactor: losses ? wins / losses : wins ? 999 : null, exposurePct: result.exposurePct,
    largestWinnerShare: wins ? Math.max(...trades.map(t => Math.max(0, t.netPnl))) / wins : null,
    pnl: trades.map(t => ({time: t.exitFillTime, gross: t.grossPnl, fees: t.feePaid, slip: t.slippagePaid, net: t.netPnl})),
    dailyEquity: [...daily].map(([day, equity]) => ({day, equity})), forcedEndpointExits: trades.filter(t => /End of data/.test(t.exitReason)).length};
}
function blockInterval(pnl, from, to, value = 'net') {
  const groups = new Map();
  for (const p of pnl) { const week = Math.floor(p.time / (7 * DAY)); groups.set(week, (groups.get(week) || 0) + p[value]); }
  const blocks = [];
  for (let w = Math.floor(from / (7 * DAY)); w <= Math.floor((to - 1) / (7 * DAY)); w++) blocks.push(groups.get(w) || 0);
  let seed = 20261119;
  const samples = [];
  for (let r = 0; r < 10000; r++) {
    let sum = 0;
    for (let i = 0; i < blocks.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; sum += blocks[seed % blocks.length]; }
    samples.push(sum / 100);
  }
  samples.sort((a, b) => a - b);
  const alpha = .05 / SPECS.length;
  return {blocks: blocks.length, alpha, lowerPct: samples[Math.floor(samples.length * alpha)],
    upperPct: samples[Math.min(samples.length - 1, Math.floor(samples.length * (1 - alpha)))], replicates: samples.length,
    note: 'UTC-week block development screen; six-specification adjustment does not correct unknown lifetime research selection.'};
}
function gates(rows, interval, incremental) {
  const base = rows.find(r => r.scenario === 'base').metrics, failures = [];
  if (base.trades < 100) failures.push('insufficient_trades');
  if (!(base.netPct > 0)) failures.push('nonpositive_net');
  if (!(base.profitFactor >= 1.2)) failures.push('profit_factor_below_1.2');
  if (base.drawdownPct > 15) failures.push('drawdown_above_15pct');
  if (!(base.largestWinnerShare <= .5)) failures.push('winner_concentration');
  if (!(interval.lowerPct > 0)) failures.push('nonpositive_adjusted_week_block_lower_bound');
  if (rows.filter(r => ['double-cost', 'delay-4h'].includes(r.scenario)).some(r => !(r.metrics.netPct > 0) || r.metrics.drawdownPct > 15)) failures.push('stress_failure');
  if (incremental && !(incremental.lowerPct > 0)) failures.push('no_incremental_compression_evidence');
  return {pass: !failures.length, failures};
}
function folds() {
  const result = [];
  for (let from = FROM + 365 * DAY; from < END; from += 90 * DAY) result.push({trainFrom: from - 365 * DAY, from, to: Math.min(END, from + 90 * DAY)});
  return result;
}
function select(training) {
  const eligible = training.filter(x => x.metrics.trades >= 20 && x.metrics.netPct > 0 && x.metrics.profitFactor >= 1.1 && x.metrics.drawdownPct <= 15);
  return eligible.map(x => ({...x, plateau: median(training.filter(y => y.spec.family === x.spec.family).map(y => (y.metrics.netPct || 0) - Math.max(0, y.metrics.drawdownPct - 10) * 2))}))
    .filter(x => x.plateau > 0).sort((a, b) => b.plateau - a.plateau || a.spec.id.localeCompare(b.spec.id))[0]?.spec.id || null;
}
module.exports = {FROM, END, WARMUP, DAY, SCENARIOS, hash, objectHash, range, checkInput, writeOnce, verified, cell, lock, metrics, blockInterval, gates, folds, select};
