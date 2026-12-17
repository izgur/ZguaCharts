'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const P = require('../scripts/btc_plan1_policy_v1'), R = require('../scripts/btc_4h_episode_rules_v1');
const S = require('../scripts/btc_4h_episode_statistics_v1');
function units() {
  require('./btc_plan1_v1').units();
  const {pinnedBytes} = require('../scripts/btc_4h_episode_study_v1');
  const parent = path.resolve(__dirname, '../reports/test-tmp'), dir = fs.mkdtempSync(path.join(parent, 'episode-pin-'));
  try {
    const file = path.join(dir, 'isolated-input.json'), bytes = '{"fixture":true}';
    fs.writeFileSync(file, bytes, {flag: 'wx'});
    assert.equal(pinnedBytes(file, P.hash(bytes)).toString(), bytes);
    fs.appendFileSync(file, ' ');
    assert.throws(() => pinnedBytes(file, P.hash(bytes)), /Pinned source\/input changed/);
    assert.throws(() => pinnedBytes(file, '0'.repeat(64)), /Pinned source\/input changed/);
  } finally {
    if (!path.resolve(dir).startsWith(parent + path.sep)) throw Error('Unsafe fixture cleanup');
    fs.rmSync(dir, {recursive: true});
  }
  const pnl = [{time: P.FROM, net: 10}, {time: P.FROM + 8 * P.DAY, net: -2}];
  const a = S.pairedIntervals(pnl, pnl, P.FROM, P.FROM + 28 * P.DAY);
  assert.deepEqual(a.incremental, {lowerPct: 0, upperPct: 0});
  assert.deepEqual(a.absolute, a.control);
  assert.equal(a.alpha, .05 / 8);
  assert.deepEqual(a, S.pairedIntervals(pnl, pnl, P.FROM, P.FROM + 28 * P.DAY));
  const empty = S.pairedIntervals([], [], P.FROM, P.FROM + 28 * P.DAY);
  assert.equal(empty.absolute.lowerPct, 0);
  assert.throws(() => S.pairedIntervals([{time: P.END, net: 1}], []));
  assert.throws(() => S.pairedIntervals([{time: P.FROM, net: NaN}], []));
  const rows = P.SCENARIOS.map(s => ({scenario: s.id, metrics: {trades: 100, netPct: 5,
    profitFactor: 1.3, drawdownPct: 5, largestWinnerShare: .1}}));
  assert(S.assess(rows, {absolute: {lowerPct: 1}, incremental: {lowerPct: 1}}).pass);
  assert(!S.assess(rows, {absolute: {lowerPct: 1}, incremental: {lowerPct: 0}}).pass);
  assert(!S.assess(rows.map(r => ({...r, metrics: {...r.metrics, trades: 99}})),
    {absolute: {lowerPct: 1}, incremental: {lowerPct: 1}}).pass);
  return {passed: true, checks: ['paired identical draws', 'deterministic bounds', 'fixed alpha',
    'invalid weekly input refusal', 'unchanged sample gates', 'source/input pin corruption refusal', 'parent firewall/receipt/resume/lock fixtures']};
}
function runAdmission(engine) {
  const bt = require(path.join(engine, 'core/backtest')), p = require(path.join(engine, 'core/research/btcProtocol'));
  const rules = require(path.join(engine, 'core/strategies/btc15m'));
  const {assertEpisodes} = require('../scripts/btc_4h_episode_study_v1');
  const start = P.FROM - P.WARMUP;
  function fixture(n = 710, special = {}, name = R.CANDIDATE, delay = 0) {
    const candidate = rules.candidates().find(c => c.id === name);
    assert(candidate);
    const execution = Array.from({length: n * 48}, (_, j) => {
      const i = Math.floor(j / 48), close = special[i] ?? (i >= 600 ? 101 : 100);
      return {time: start + j * 300, open: close, close, high: close + 2, low: close - 2, volume: 100};
    });
    return {source: 'bybit_spot', symbol: 'BTCUSDT', strategy: candidate.strategy, interval: '4h', executionInterval: '5m',
      candles: p.aggregate(execution, 14400), executionCandles: execution, regimeCandles: [], tradeStartTime: P.FROM,
      params: {...candidate.params, strictResearch: true, shortMode: false, reversionDirection: 'long', accountEquity: 10000,
        riskPct: .0025, maxPositionPct: 100, maxNotional: 10000, fillModel: 'next-open', feePct: .1, slippagePct: .02, entryDelayBars: delay}};
  }
  const run = options => bt.runBacktestOnCandles(options);
  const longEpisode = fixture(), single = run(longEpisode), control = run(fixture(710, {}, R.CONTROL));
  assert.equal(single.tradeList.length, 1, 'one entry in an uninterrupted episode');
  assert(control.tradeList.length > 1, 'unchanged control can reenter');
  assertEpisodes(single.tradeList, longEpisode.candles);
  assert.equal(single.tradeList[0].entrySignalTime, P.FROM, 'episode at scoring start remains eligible');
  assert.equal(single.tradeList[0].entryFillTime, P.FROM + 14400);
  const warm = fixture(); warm.tradeStartTime = P.FROM + 14400;
  const warmTrades = run(warm).tradeList;
  assert.equal(warmTrades[0].entrySignalTime, warm.tradeStartTime, 'unfilled pre-start setup cannot consume an episode');
  for (const special of [{660: 100}, {620: 100}]) {
    const options = fixture(730, special), result = run(options);
    assert.equal(result.tradeList.length, 2, 'equality re-arms; episode can change while already positioned');
    assertEpisodes(result.tradeList, options.candles);
  }
  const delayOptions = fixture(730, {601: 100}, R.CANDIDATE, 1), delayed = run(delayOptions);
  assert.equal(delayed.tradeList[0].entrySignalTime, P.FROM);
  assert.equal(delayed.tradeList[0].entryFillTime, P.FROM + 28800);
  assert.equal(delayed.tradeList.length, 2, 'delayed original-episode entry does not consume new signal episode');
  assertEpisodes(delayed.tradeList, delayOptions.candles);
  const through = start + 670 * 14400, prefix = run({...longEpisode,
    candles: longEpisode.candles.filter(b => b.time < through), executionCandles: longEpisode.executionCandles.filter(b => b.time < through)});
  assert.deepEqual(prefix.tradeList.filter(t => !/End of data/.test(t.exitReason)), single.tradeList.filter(t => !/End of data/.test(t.exitReason)));
  assert.throws(() => assertEpisodes([...single.tradeList, ...single.tradeList], longEpisode.candles), /Duplicate/);
  const unfilled = fixture(601);
  assert.equal(run(unfilled).tradeList.length, 0, 'final unfilled signal is not a trade');
  const controlParams = rules.candidates().find(c => c.id === R.CONTROL).params;
  assert.deepEqual(rules.candidates().find(c => c.id === R.CANDIDATE).params, controlParams);
  for (const mode of ['both', 'gap', 'entry', 'terminal']) {
    const options = fixture(612);
    options.executionCandles = options.executionCandles.map(b => ({...b, open: 100, close: 100, high: 102, low: 98}));
    const fill = 601 * 48;
    if (mode !== 'terminal') {
      const j = mode === 'entry' ? fill : fill + 1, open = mode === 'gap' || mode === 'entry' ? 80 : 100;
      options.executionCandles[j] = {...options.executionCandles[j], open, close: open, low: 70, high: mode === 'both' ? 140 : 102};
    }
    options.candles = p.aggregate(options.executionCandles, 14400);
    options.customEntry = (f, i) => ({passed: i === 600, side: 'long', blockers: []});
    const result = run(options), t = result.tradeList[0]; assert.equal(result.tradeList.length, 1);
    assert(Math.abs(t.size - 25 / 8.8) < .000001);
    assert(Math.abs(t.grossPnl - t.feePaid - t.slippagePaid - t.netPnl) < .002);
    assert(Math.abs(10000 + t.netPnl - result.equityCurve.at(-1).equity) < .02);
    if (mode === 'terminal') assert(/End of data/.test(t.exitReason));
    else {
      assert(/stop/.test(t.exitReason));
      const base = mode === 'entry' ? 80 : 100, entry = base * 1.0002;
      const rawExit = Math.min(mode === 'gap' ? 80 : base, entry - 8.8), exit = rawExit * .9998, qty = 25 / 8.8;
      assert(Math.abs(t.netPnl - (qty * (exit - entry) - qty * (entry + exit) * .001)) < .002);
    }
    P.metrics(result, P.FROM, start + 612 * 14400);
    if (mode === 'terminal') {
      assert.throws(() => run({...options, executionCandles: options.executionCandles.filter((_, i) => i !== fill)}), /coverage/);
      assert.throws(() => run({...options, executionCandles: [...options.executionCandles, options.executionCandles[0]]}), /duplicate/);
      assert.throws(() => run({...options, executionCandles: []}), /real lower/);
      assert.throws(() => run({...options, incremental: true}), /paper checkpoints/);
      assert.throws(() => run({...options, symbol: 'ETHUSDT'}), /restricted|requires BTCUSDT/);
      assert.throws(() => run({...options, params: {...options.params, riskPct: .05}}), /risk\/exposure/);
      const capped = run({...options, params: {...options.params, initialStopAtrMultiplier: .001}});
      assert(capped.tradeList.every(t => t.notional * 1.001 <= 10000.01));
    }
  }
  return {passed: true, at: new Date().toISOString(), fixtureOnly: true, unitAdmission: units(),
    checks: ['real adapter repeated-entry suppression', 'closed-bar next-open timing', 'warmup/scoring episode',
      'unfilled setups', 'equality re-arming', 'episode change while positioned', 'pending delay across boundary',
      'completed trade prefix invariance', 'actual filled-entry consumption and duplicate rejection',
      'unchanged protective params', 'stop-first both-touched', 'gap stop', 'entry-bar stop', 'terminal close',
      'independent quantity/fees/net accounting', 'cash cap', 'missing/duplicate execution refusal',
      'wrong symbol/risk/incremental refusal'],
    controlMarketParity: 'Required separately for all four control cells before scoring candidate cells; not asserted by fixtures.'};
}
if (require.main === module) {
  const root = path.resolve(__dirname, '../reports/test-tmp'); fs.mkdirSync(root, {recursive: true});
  const dir = fs.mkdtempSync(path.join(root, 'episode-admission-'));
  try {
    const {copyEngine, registration} = require('../scripts/btc_4h_episode_study_v1'); registration();
    const engine = path.join(dir, 'engine'); copyEngine(engine);
    console.log(JSON.stringify(runAdmission(engine)));
  } finally {
    if (!path.resolve(dir).startsWith(root + path.sep)) throw Error('Unsafe fixture cleanup');
    fs.rmSync(dir, {recursive: true});
  }
}
module.exports = {units, runAdmission};
