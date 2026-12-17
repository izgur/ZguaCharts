const fs = require('fs'), path = require('path'), crypto = require('crypto');
const stats = require('./btc_entry_quality_metrics'), costs = require('./btc_research_cost_views');
const original = require('./btc_prospective_flow_v1');
const BASE = path.resolve(__dirname, '../reports/research-campaigns');
const DIR = path.join(BASE, 'btc-event-flow-prospective-v1'), DATA = path.resolve(__dirname, '../reports/market-event-flow-v1');
const M = 60000, DAY = 86400000;
const hash = value => crypto.createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file));
const once = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2), { flag: 'wx' });
const CODE = ['btc_event_flow_protocol_v1.js', 'btc_event_flow_measurement_v1.js', 'collect_btc_event_flow_v1.js', 'btc_shadow_book_v1.js', 'btc_entry_quality_metrics.js', 'btc_research_cost_views.js'];
const sourceHash = () => hash(CODE.map(f => [f, fs.readFileSync(path.join(__dirname, f), 'utf8')]));
function readPlan() { return read(path.join(DIR, 'plan.json')); }
function prepare(now = Date.now()) {
  if (fs.existsSync(path.join(DIR, 'plan.json'))) { const plan = readPlan(); verify(plan); return plan; }
  if (fs.existsSync(DIR)) throw Error('Unplanned event-flow directory requires audit');
  if (now >= Date.parse('2026-11-11T00:00:00Z')) throw Error('Cannot register after development starts');
  const old = read(path.join(original.DIR, 'plan.json')); original.verify(old);
  const plan = { createdAt: new Date(now).toISOString(), symbol: 'BTCUSDT', market: 'spot', paperOnly: true, sourceHash: sourceHash(), originalPlanHash: hash(old),
    developmentStart: Date.parse('2026-11-11T00:00:00Z'), developmentEnd: Date.parse('2026-11-24T00:00:00Z'),
    validationStart: Date.parse('2026-12-15T00:00:00Z'), validationEnd: Date.parse('2026-12-30T23:00:00Z'), collectionEnd: Date.parse('2026-12-30T23:00:00Z'),
    timeframes: [{ name: '15m', minutes: 15, developmentEpisodes: 100, validationEpisodes: 50 }, { name: '1h', minutes: 60, developmentEpisodes: 60, validationEpisodes: 30 }, { name: '4h', minutes: 240, developmentEpisodes: 20, validationEpisodes: 15 }],
    familySize: 3, alpha: .05 / 3, developmentDays: 7, validationDays: 5, minimumBlocks: 5,
    rule: 'One comparison per frame: nonnegative prior15m price momentum baseline versus identical baseline plus positive five-minute observed BBO-event OFI. No trade-imbalance threshold, extra indicator, parameter grid or tuned exit. Shared features; cadence/holding horizon equals intended signal frame.',
    features: 'Receiver-time minute aggregates. At decision D use 15 complete minutes D-16m through D-2m; five-minute OFI sums D-6m through D-2m. Every unique minute needs a post-append hash receipt available strictly before D. Normalize OFI by positive mean BBO depth only for disclosure; gate remains OFI>0.',
    measurement: 'Cont/Kukanov/Stoikov BBO-change equation on consecutive observed level50 messages. Snapshot/reconnect/invalid-sequence minutes are partial. Bundled updates are not every underlying exchange order event, and do not identify cancellation versus execution individually. >=55 fresh receiver seconds, trades and contributions required per complete minute.',
    execution: 'Spot long-only first received-trade proxies within5s of receiver-minute entry and exit; complete intervening minutes. Fixed next decision-time entry, horizon exit, same costs for baseline/filter. These are not executable quotes or actual fills.',
    costs: { feePctPerSide: .1, slippageBpsPerSide: 2, euFeePctPerSide: .25, doubleFeePctPerSide: .2, doubleSlippageBpsPerSide: 4, accountVerified: false, sources: costs.SOURCES },
    gates: 'Predeclared cadence-specific counts reflect different maximum opportunities, not observed outcomes. Smaller 4h cohorts are low-powered diagnostics. All cells require distinct-day/block gates and positive family-adjusted doubled-cost absolute and matched primary-net excess lower bounds in BOTH stages. Passing permits manual research review only, never promotion or trading readiness.',
    validationPolicy: 'No scoring/reading Nov24-Dec15 blackout. New validation is inaccessible until its entire window ends. Seal development first; validation once. No original reserved validation or historical/final holdout is read. Stage features/outcomes cannot cross its boundaries. No future evaluation dates are extended.',
    denseQuotes: { anchorsMinutes: 1, offsetsMs: [0, 100, 250, 500, 1000, 2000], maximumSchedulerDelayMs: 75, maximumQuoteAgeMs: 1000, notionalsUsdt: [100, 1000, 10000], selection: 'Every UTC receiver-clock minute, covering all15m/1h/4h boundaries; never signal-selected. Actual capture/receiver/exchange times disclosed. Missing offsets stay missing; clock offset and feed bundling prohibit claims of measured network/execution latency.' },
    references: ['https://arxiv.org/abs/1011.6402', 'https://bybit-exchange.github.io/docs/v5/websocket/public/orderbook', 'https://bybit-exchange.github.io/docs/v5/websocket/public/trade'],
    safeguards: ['No existing source/report/candidate changes.', 'Gross, assumed-Bybit-fees/net, EU and doubled costs always shown with counts.', 'No orders, leverage, maker fill assumptions or account secrets.', 'No multiple-testing claim covering lifetime research; three fixed new comparisons only.'] };
  fs.mkdirSync(DIR); once(path.join(DIR, 'plan.json'), plan); once(path.join(DIR, 'plan.receipt.json'), { hash: hash(plan) }); return plan;
}
function verify(plan) {
  const old = read(path.join(original.DIR, 'plan.json')); original.verify(old);
  if (hash(plan) !== read(path.join(DIR, 'plan.receipt.json')).hash || sourceHash() !== plan.sourceHash || hash(old) !== plan.originalPlanHash) throw Error('Frozen event-flow source/plan/parent changed');
}
function bounds(plan, stage, now) {
  if (!['development', 'validation'].includes(stage)) throw Error('Unknown stage');
  if (stage === 'validation' && now < plan.validationEnd) throw Error('New validation remains locked until its end');
  return { start: plan[stage + 'Start'], end: Math.min(now, plan[stage + 'End']) };
}
function loadInput(plan, range, asOfMs, { dir = DATA, io = fs } = {}) {
  const raw = new Map(), receipts = new Map();
  function add(map, key, value) { if (!map.has(key)) map.set(key, []); map.get(key).push(value); }
  for (let day = Math.floor(range.start / DAY) * DAY; day < range.end; day += DAY) {
    const key = new Date(day).toISOString().slice(0, 10);
    for (const [name, kind] of [[key + '.jsonl', 'data'], ['receipts-' + key + '.jsonl', 'receipt']]) {
      const file = path.join(dir, name); if (!io.existsSync(file)) continue;
      if (io.statSync(file).size > 64 * 1024 * 1024) throw Error('Event-flow read bound exceeded');
      const text = io.readFileSync(file, 'utf8');
      for (const line of text.slice(0, text.lastIndexOf('\n') + 1).split('\n').filter(Boolean)) {
        const r = JSON.parse(line);
        if (r.minute < range.start || r.minute + M > range.end || !Number.isSafeInteger(r.minute)) continue;
        if (kind === 'receipt') add(receipts, r.minute, r);
        else if (r.type === 'minute') {
          if (r.symbol !== 'BTCUSDT' || r.market !== 'spot' || r.paperOnly !== true || r.protocolHash !== hash(plan)) throw Error('Event minute scope/protocol mismatch');
          add(raw, r.minute, { row: r, hash: crypto.createHash('sha256').update(line).digest('hex') });
        }
      }
    }
  }
  const rows = [], availability = {};
  for (const [minute, candidates] of raw) {
    const proof = receipts.get(minute) || []; if (candidates.length !== 1 || proof.length !== 1) continue;
    const r = candidates[0].row, p = proof[0];
    if (p.hash !== candidates[0].hash || !Number.isSafeInteger(p.availableAt) || p.availableAt < minute + M || p.availableAt > asOfMs || r.partial !== false || r.bookCoveredSeconds < 55 || r.contributions < 1 || r.trades < 1 || ![r.ofi, r.meanBboDepth, r.open, r.close, r.firstTradeReceivedAt].every(Number.isFinite) || r.meanBboDepth <= 0 || r.open <= 0 || r.close <= 0 || r.firstTradeReceivedAt < minute || r.firstTradeReceivedAt >= minute + M) continue;
    rows.push(r); availability[minute] = p.availableAt;
  }
  return { rows: rows.sort((a, b) => a.minute - b.minute), availability, bounds: range, asOfMs };
}
function feature(index, available, decision, range) {
  const rows = [];
  for (let t = decision - 16 * M; t <= decision - 2 * M; t += M) {
    const r = index.get(t);
    if (t < range.start || !r || !(available[t] < decision)) return null;
    rows.push(r);
  }
  const flow = rows.slice(-5), ofi = flow.reduce((a, r) => a + r.ofi, 0), depth = flow.reduce((a, r) => a + r.meanBboDepth, 0) / 5;
  return { momentumBps: (rows.at(-1).close / rows[0].open - 1) * 10000, ofi, normalizedOfi: ofi / depth };
}
function episodes(input, plan) {
  const index = new Map(input.rows.map(r => [r.minute, r])), output = [];
  for (const frame of plan.timeframes) {
    const step = frame.minutes * M;
    for (let decision = Math.ceil(input.bounds.start / step) * step; decision + step + M <= input.bounds.end; decision += step) {
      const f = feature(index, input.availability, decision, input.bounds); if (!f || f.momentumBps < 0) continue;
      const exit = decision + step; let complete = true;
      for (let t = decision; t <= exit; t += M) if (!index.has(t)) { complete = false; break; }
      if (!complete || index.get(decision).firstTradeReceivedAt - decision > 5000 || index.get(exit).firstTradeReceivedAt - exit > 5000) continue;
      const day = Math.floor(decision / DAY), bin = f.momentumBps < 5 ? 'small' : f.momentumBps < 15 ? 'medium' : 'large';
      output.push({ ...f, ...costs.spotViews(index.get(decision).open, index.get(exit).open), timeframe: frame.name, entryTime: decision, exitTime: exit, day, week: day, stratum: day + ':' + bin });
    }
  }
  return output;
}
function evaluate(rows, plan, stage) {
  return plan.timeframes.map(frame => {
    const pool = rows.filter(r => r.timeframe === frame.name), selected = stats.nonoverlap(pool.filter(r => r.ofi > 0));
    const name = `Btc${frame.name}BookEventPressureProspectiveV1`, summary = costs.summarize(selected);
    const absolute = stats.weeklyInterval(selected, 'doubleCostNetBps', plan.alpha, stats.seed(stage + name));
    const comparison = stats.compare(selected, pool, stage + name, { draws: 100, alpha: plan.alpha });
    const failures = [];
    if (summary.count < frame[stage + 'Episodes']) failures.push('insufficient_episodes');
    if (summary.days < plan[stage + 'Days'] || absolute.blocks < plan.minimumBlocks) failures.push('insufficient_days_or_blocks');
    if (!(absolute.lower > 0)) failures.push('no_positive_double_cost_lower_bound');
    if (!comparison.available || !(comparison.excessInterval.lower > 0)) failures.push('no_incremental_ofi_lower_bound');
    return { name, intendedTimeframe: frame.name, baseline: costs.summarize(stats.nonoverlap(pool)), filtered: summary,
      absoluteDoubleCostInterval: { ...absolute, blockUnit: 'UTC-day' }, comparison: { ...comparison, note: 'Matched UTC-day and price-momentum bins; repeated development is not independent validation. New future validation is separately locked.' }, failures, passes: failures.length === 0 };
  });
}
function verifySaved(key, plan, { dir = DIR, io = fs } = {}) {
  const get = name => JSON.parse(io.readFileSync(path.join(dir, key + name)));
  const report = get('.json'), input = get('-input.json');
  if (hash(report) !== get('.json.receipt.json').hash || report.inputHash !== hash(input) || report.planHash !== hash(plan) || report.paperOnly !== true || report.symbol !== 'BTCUSDT' || report.reservedHoldoutConsumed !== false) throw Error('Event-flow saved receipt/scope mismatch');
  return report;
}
function main() {
  const arg = process.argv[2] || '--checkpoint';
  if (process.argv.length > 3 || !['--prepare', '--checkpoint', '--validate'].includes(arg)) throw Error('Unknown event-flow command');
  const now = Date.now(), plan = prepare(now); verify(plan);
  if (arg === '--prepare') { console.log(JSON.stringify({ phase: 'protocol-frozen', planHash: hash(plan), directory: DIR })); return; }
  const stage = arg === '--validate' ? 'validation' : 'development', range = bounds(plan, stage, now);
  if (now < plan.developmentStart) { console.log(JSON.stringify({ phase: 'waiting-for-development', start: new Date(plan.developmentStart).toISOString() })); return; }
  const key = stage === 'validation' ? 'validation' : now >= plan.developmentEnd ? 'development-final' : 'development-' + new Date(now).toISOString().slice(0, 10);
  const lock = path.join(DIR, 'worker.lock'); once(lock, { pid: process.pid, at: new Date(now).toISOString() });
  try {
    for (const name of fs.readdirSync(DIR).filter(n => n.endsWith('.started.json'))) if (!fs.existsSync(path.join(DIR, name.replace('.started.json', '.json')))) throw Error('Interrupted event-flow attempt requires audit');
    for (const name of fs.readdirSync(DIR).filter(n => /^(development-(?:\d{4}-\d{2}-\d{2}|final)|validation)\.json$/.test(n))) verifySaved(name.slice(0, -5), plan);
    if (fs.existsSync(path.join(DIR, key + '.json'))) { console.log(JSON.stringify({ phase: 'preserved', key })); return; }
    if (stage === 'validation' && !fs.existsSync(path.join(DIR, 'development-final.json'))) throw Error('Seal development first');
    once(path.join(DIR, key + '.started.json'), { at: new Date(now).toISOString(), planHash: hash(plan) });
    const input = loadInput(plan, range, now); once(path.join(DIR, key + '-input.json'), input);
    const result = { at: new Date().toISOString(), symbol: 'BTCUSDT', market: 'spot', paperOnly: true, reservedHoldoutConsumed: false,
      stage, bounds: range, planHash: hash(plan), inputHash: hash(input), acceptedMinutes: input.rows.length, results: evaluate(episodes(input, plan), plan, stage), candidatesForManualReview: [] };
    if (stage === 'validation') {
      const dev = verifySaved('development-final', plan);
      result.candidatesForManualReview = result.results.filter(r => r.passes && dev.results.some(d => d.name === r.name && d.passes)).map(r => r.name);
    }
    verify(plan); once(path.join(DIR, key + '.json'), result); once(path.join(DIR, key + '.json.receipt.json'), { hash: hash(result) });
    console.log(JSON.stringify({ key, acceptedMinutes: result.acceptedMinutes, candidatesForManualReview: result.candidatesForManualReview, results: result.results.map(r => ({ name: r.name, count: r.filtered.count, failures: r.failures })) }));
  } finally { fs.unlinkSync(lock); }
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = { DIR, DATA, hash, readPlan, prepare, verify, bounds, loadInput, feature, episodes, evaluate, verifySaved, main };
