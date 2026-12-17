'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const P = require('../scripts/btc_plan1_policy_v1'), R = require('../scripts/btc_plan1_rules_v1');
function units() {
  assert.equal(R.SPECS.length, 6);
  assert(R.SPECS.every(s => s.id.includes('4h')));
  assert.equal(R.median([3, 1, 2, 4]), 2.5);
  assert.throws(() => P.range(P.FROM, P.END + 14400), /firewall/);
  assert.throws(() => P.range(P.FROM - P.WARMUP - 14400, P.END), /firewall/);
  assert.throws(() => P.range(P.FROM + 1, P.END), /firewall/);
  P.range(P.FROM - P.WARMUP, P.END);
  assert(P.folds().every(f => f.trainFrom >= P.FROM && f.to <= P.END && f.from - f.trainFrom === 365 * P.DAY));
  const frame = Array.from({length: 700}, (_, i) => ({time: i * 14400, open: 100, close: 100 + i * .1,
    low: 99, high: 180, atr14: 2, priorHigh20: 100, ema20: 105, ema50: 110, ema200: 90}));
  for (const spec of R.SPECS) for (const i of [601, 650]) {
    assert.equal(R.condition(frame, i, spec), R.condition(frame.slice(0, i + 1), i, spec), 'future append cannot change a signal');
  }
  const compression = R.SPECS.find(s => s.compressionBars);
  const compressed = frame.map(b => ({...b, close: 100, priorHigh20: 99}));
  compressed[649].atr14 = .1;
  assert(R.condition(compressed, 650, compression));
  compressed[650].atr14 = 9999;
  assert(R.condition(compressed, 650, compression), 'current breakout volatility must not determine prior compression');
  const noTrades = {tradeList: [], equityCurve: [{time: P.FROM, equity: 10000}], researchRiskCurve: [], exposurePct: 0};
  assert.equal(P.metrics(noTrades, P.FROM, P.END).grossPct, null);
  assert.equal(P.metrics(noTrades, P.FROM, P.END).netPct, null);
  const negative = P.blockInterval([{time: P.FROM, net: -100}], P.FROM, P.FROM + 28 * P.DAY);
  assert(negative.lowerPct <= 0);
  assert.deepEqual(negative, P.blockInterval([{time: P.FROM, net: -100}], P.FROM, P.FROM + 28 * P.DAY));
  const rows = P.SCENARIOS.map(s => ({scenario: s.id, metrics: {trades: 101, netPct: 5, profitFactor: 1.3, drawdownPct: 5, largestWinnerShare: .1}}));
  assert(P.gates(rows, {lowerPct: 1}).pass);
  assert(!P.gates(rows, {lowerPct: -1}).pass);
  assert(!P.gates(rows, {lowerPct: 1}, {lowerPct: 0}).pass);
  const training = R.SPECS.map(spec => ({spec, metrics: {trades: 25, netPct: -1, profitFactor: .8, drawdownPct: 5}, laterTestReturn: 999}));
  assert.equal(P.select(training), null, 'later profitable returns cannot select a losing training model');
  training[5].metrics = {trades: 25, netPct: 2, profitFactor: 1.3, drawdownPct: 5};
  assert.equal(P.select(training), training[5].spec.id);
  const parent = path.resolve(__dirname, '../reports/test-tmp'); fs.mkdirSync(parent, {recursive: true});
  const dir = fs.mkdtempSync(path.join(parent, 'plan1-fixture-'));
  try {
    let calls = 0;
    const first = P.cell(dir, 'a.json', 'one', () => ({value: ++calls}));
    assert.equal(P.cell(dir, 'a.json', 'one', () => { throw Error('must reuse'); }).value, first.value);
    assert.equal(calls, 1);
    assert.throws(() => P.cell(dir, 'a.json', 'two', () => ({})), /identity/);
    assert.throws(() => P.cell(dir, 'orphan.json', 'one', () => { throw Error('interrupted'); }), /interrupted/);
    assert.throws(() => P.cell(dir, 'orphan.json', 'one', () => ({})), /interrupted cell/);
    P.lock(dir, () => assert.throws(() => P.lock(dir, () => {}), /EEXIST/));
    assert(!fs.existsSync(path.join(dir, 'worker.lock')));
    fs.appendFileSync(path.join(dir, 'a.json'), ' ');
    assert.throws(() => P.verified(dir, 'a.json'), /corrupt receipt/);
  } finally {
    if (!path.resolve(dir).startsWith(parent + path.sep)) throw Error('Unsafe fixture cleanup');
    fs.rmSync(dir, {recursive: true});
  }
  return {passed: true, categories: ['one timeframe', 'past-only rules', 'protected ranges', 'nullable empty cohorts',
    'deterministic adjusted blocks', 'no future selection', 'receipt corruption', 'exclusive lock', 'cell resumption', 'orphan refusal']};
}
function runAdmission(engine) {
  const bt = require(path.join(engine, 'core/backtest')), p = require(path.join(engine, 'core/research/btcProtocol'));
  const rules = require(path.join(engine, 'core/strategies/btc15m'));
  const start = Date.parse('2021-09-23T00:00:00Z') / 1000, n = 612, signal = 600, fill = (signal + 1) * 48;
  const candidate = rules.candidates().find(c => /Plan1BreakoutControl|SimpleBreakoutBaseline/.test(c.id));
  if (!candidate) throw Error('Admission breakout control missing');
  const fixture = mode => {
    const execution = Array.from({length: n * 48}, (_, i) => ({time: start + i * 300, open: 100, high: 102, low: 98, close: 100, volume: 100}));
    if (mode !== 'terminal') {
      const index = mode === 'entry-stop' ? fill : fill + 1, open = mode === 'gap-stop' || mode === 'entry-stop' ? 80 : 100;
      execution[index] = {...execution[index], open, close: open, low: 70, high: mode === 'both' ? 140 : 102};
    }
    return {source: 'bybit_spot', symbol: 'BTCUSDT', strategy: candidate.strategy, interval: '4h', executionInterval: '5m',
      candles: p.aggregate(execution, 14400), executionCandles: execution, regimeCandles: [], tradeStartTime: start + signal * 14400,
      customEntry: (f, i) => ({passed: i === signal, side: 'long', blockers: []}),
      params: {...candidate.params, strictResearch: true, shortMode: false, reversionDirection: 'long', accountEquity: 10000,
        riskPct: .0025, maxPositionPct: 100, maxNotional: 10000, fillModel: 'next-open', feePct: .1, slippagePct: .02}};
  };
  const checks = [];
  for (const mode of ['both', 'gap-stop', 'entry-stop', 'terminal']) {
    const options = fixture(mode), result = bt.runBacktestOnCandles(options);
    assert.equal(result.tradeList.length, 1);
    const t = result.tradeList[0];
    assert(t.entryFillTime > t.entrySignalTime);
    assert(Math.abs(t.grossPnl - t.feePaid - t.slippagePaid - t.netPnl) < .01);
    assert(Math.abs(10000 + t.netPnl - result.equityCurve.at(-1).equity) < .02);
    assert(Math.abs(t.size - 25 / 8.8) < .000001);
    if (mode !== 'terminal') {
      assert(/stop/.test(t.exitReason));
      const entryBase = mode === 'entry-stop' ? 80 : 100;
      const entry = entryBase * 1.0002, raw = Math.min(mode === 'gap-stop' ? 80 : entryBase, entry - 8.8), exit = raw * .9998;
      const qty = 25 / 8.8, fees = qty * (entry + exit) * .001, net = qty * (exit - entry) - fees;
      assert(Math.abs(t.netPnl - net) < .002, 'independent gap/stop-first arithmetic');
    } else assert(/End of data/.test(t.exitReason));
    P.metrics(result, options.tradeStartTime, start + n * 14400);
    checks.push(mode);
  }
  const options = fixture('terminal');
  assert.throws(() => bt.runBacktestOnCandles({...options, executionCandles: options.executionCandles.filter((_, i) => i !== fill)}), /coverage/);
  assert.throws(() => bt.runBacktestOnCandles({...options, executionCandles: []}), /real lower/);
  assert.throws(() => bt.runBacktestOnCandles({...options, executionCandles: [...options.executionCandles, options.executionCandles[0]]}), /duplicate/);
  assert.throws(() => bt.runBacktestOnCandles({...options, params: {...options.params, riskPct: .05}}), /risk\/exposure/);
  assert.throws(() => bt.runBacktestOnCandles({...options, incremental: true}), /paper checkpoints/);
  assert.throws(() => bt.runBacktestOnCandles({...options, symbol: 'ETHUSDT'}), /restricted|requires BTCUSDT/);
  const cashCapped = bt.runBacktestOnCandles({...options, params: {...options.params, initialStopAtrMultiplier: .001}});
  assert(cashCapped.tradeList.every(t => t.notional + t.notional * .001 <= 10000.01));
  const delayed = bt.runBacktestOnCandles({...options, params: {...options.params, entryDelayBars: 1}});
  assert(delayed.tradeList.every(t => t.entryFillTime === t.entrySignalTime + 28800));
  const prefixOptions = fixture('gap-stop'), full = bt.runBacktestOnCandles(prefixOptions);
  const stop = start + 606 * 14400;
  const prefix = bt.runBacktestOnCandles({...prefixOptions, candles: prefixOptions.candles.filter(b => b.time < stop), executionCandles: prefixOptions.executionCandles.filter(b => b.time < stop)});
  assert.deepEqual(prefix.tradeList, full.tradeList, 'appending future candles cannot change a completed trade');
  return {passed: true, at: new Date().toISOString(), fixtureOnly: true, timeframe: '4h', checks: [...checks,
    'independent accounting', 'cash exposure including fees', 'missing/duplicate execution refusal', 'wrong symbol refusal',
    'excess risk refusal', 'next-open delay', 'completed trade prefix causality', 'no incremental checkpoints'],
    resumption: 'Whole completed cells only; no partial backtest stitching or incremental paper state is supported.',
    benchmarks: 'Plan1 has no external or higher-timeframe benchmark feature; unavailable benchmark is never substituted with synthetic data.'};
}
if (require.main === module) {
  console.log(JSON.stringify(units()));
  console.log(JSON.stringify(runAdmission(path.resolve(__dirname, '../reports/research-campaigns/btc-fixed-history-v1/4h/engine'))));
}
module.exports = {units, runAdmission};
