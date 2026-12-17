'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'reports/research-campaigns/legacy-and-breakout-audit-20261118-v1');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file));
function save(name, value) {
  const raw = JSON.stringify(value, null, 2);
  fs.writeFileSync(path.join(OUT, name), raw, {flag: 'wx'});
  fs.writeFileSync(path.join(OUT, name + '.receipt.json'), JSON.stringify({sha256: hash(raw)}), {flag: 'wx'});
}
function coverage(rows, step, from, to) {
  const times = new Set(); let invalid = 0;
  for (const b of rows) {
    if (!Number.isInteger(b.time) || b.time % step || times.has(b.time) ||
        !['open', 'high', 'low', 'close', 'volume'].every(k => Number.isFinite(b[k])) ||
        b.low <= 0 || b.high < Math.max(b.open, b.close) || b.low > Math.min(b.open, b.close) || b.volume < 0) invalid++;
    times.add(b.time);
  }
  let missing = 0;
  for (let t = from; t < to; t += step) if (!times.has(t)) missing++;
  return {count: rows.length, first: rows[0]?.time ?? null, last: rows.at(-1)?.time ?? null,
    expected: (to - from) / step, missing, invalid, complete: !missing && !invalid};
}
function economics(result) {
  const trades = result.tradeList;
  const sum = key => trades.reduce((s, t) => s + Number(t[key] || 0), 0);
  const gross = sum('grossPnl'), fees = sum('feePaid'), slippage = sum('slippagePaid'), net = sum('netPnl');
  if (Math.abs(gross - fees - slippage - net) > .05) throw Error('Trade cost reconciliation failed');
  return {trades: trades.length, grossPct: gross / 100, feesOnlyPct: (gross - fees) / 100,
    netPct: net / 100, feesCurrency: fees, slippageCurrency: slippage,
    reportedCurveReturnPct: result.totalReturn, curveMinusLedgerCurrency: result.totalReturn * 100 - net,
    drawdownPct: result.maxDrawdown, profitFactor: result.profitFactor};
}
function attribution(trades, key) {
  const groups = new Map();
  for (const trade of trades) {
    const label = key(trade), a = groups.get(label) || {label, count: 0, gross: 0, fees: 0, slippage: 0, net: 0};
    a.count++; a.gross += trade.grossPnl; a.fees += trade.feePaid; a.slippage += trade.slippagePaid; a.net += trade.netPnl;
    groups.set(label, a);
  }
  return [...groups.values()];
}
function concentration(trades) {
  const wins = trades.filter(t => t.netPnl > 0).map(t => t.netPnl).sort((a, b) => b - a);
  const net = trades.reduce((s, t) => s + t.netPnl, 0), totalWins = wins.reduce((a, b) => a + b, 0);
  return {largestWinnerShareOfPositivePnl: totalWins ? wins[0] / totalWins : null,
    netWithoutLargestWinnerPct: (net - (wins[0] || 0)) / 100,
    netWithoutFiveLargestWinnersPct: (net - wins.slice(0, 5).reduce((a, b) => a + b, 0)) / 100,
    interpretation: 'Arithmetic deletion attribution only; not a rerun with those entries removed or a causal counterfactual.'};
}
function legacy() {
  const cases = [
    ['20261012-030048', 'XRPUSDT', 'RelativeStrengthV2', 312.7322],
    ['20261007-161112', 'XRPUSDT', 'SimpleAtrTrendV2', 338.9831],
    ['20261021-040320', 'BNBUSDT', 'VwapReversion15mV1', 188.1416]
  ];
  const bt = require('../core/backtest'), rows = [];
  for (const [stamp, symbol, strategy, expected] of cases) {
    const file = path.join(ROOT, 'reports/research-batches/multi-strategy-optimizer-batch-' + stamp + '.json');
    const original = read(file), chosen = original.rows.find(r => r.symbol === symbol && r.strategy === strategy && !r.isActiveBaseline);
    if (!chosen || chosen.totalReturnPct !== expected) throw Error('Archived claim changed');
    // Timings bound the requested window, not proof of actual original candle coverage.
    const to = Math.floor(Date.parse(original.timings.startedAt) / 1000 / 900) * 900, from = to - 730 * 86400;
    const inputs = {}, sourceReceipts = {};
    for (const [tf, step] of [['15m', 900], ['5m', 300]]) {
      const source = path.join(ROOT, '.research-cache/bybit_' + symbol + '_' + tf + '.json');
      const raw = fs.readFileSync(source), candles = JSON.parse(raw).filter(b => b.time >= from && b.time < to);
      inputs[tf] = candles;
      sourceReceipts[tf] = {path: path.relative(ROOT, source), currentFileHash: hash(raw),
        selectedHash: hash(JSON.stringify(candles)), coverage: coverage(candles, step, from, to)};
      save(symbol + '-' + strategy + '-' + tf + '-input.json', candles);
    }
    const reasons = ['Original immutable candles and original engine snapshot are absent; actual original start/end cannot be certified'];
    if (!sourceReceipts['15m'].coverage.complete) reasons.push('Current signal history does not cover requested 730-day window');
    if (!sourceReceipts['5m'].coverage.complete) reasons.push('Current execution history does not cover requested 730-day window');
    if (strategy === 'RelativeStrengthV2') reasons.push('Original BTC benchmark snapshot absent; reserved BTC periods will not be opened to synthesize it');
    if (chosen.params.reversionDirection === 'short') reasons.push('Short-only setup cannot be relabeled long-only spot; funding/margin/liquidation not modeled');
    const row = {symbol, strategy, intendedTimeframe: '15m', archivedReportedReturnPct: expected,
      archivedTrades: chosen.trades, archivedDrawdownPct: chosen.maxDrawdownPct,
      archiveFile: path.relative(ROOT, file), archiveHash: hash(fs.readFileSync(file)), params: chosen.params,
      requestedWindowEstimate: {from, to, actualOriginalCoverageKnown: false}, sourceReceipts,
      exactReproduction: {status: 'unavailable', reasons}, corrected730DayEvaluation: {status: 'blocked', reasons},
      forensicReplay: null};
    if (strategy !== 'RelativeStrengthV2') {
      console.log('Forensic cache replay: ' + strategy + ' ' + symbol);
      const result = bt.runBacktestOnCandles({source: 'bybit', symbol, strategy, interval: '15m', executionInterval: '5m',
        candles: inputs['15m'], executionCandles: inputs['5m'], regimeCandles: [],
        params: {...chosen.params, accountEquity: 10000, feePct: .055, slippagePct: .02}});
      row.forensicReplay = {status: 'completed-not-comparable', ...economics(result),
        market: 'legacy linear-style assumption, not validated spot or perpetual execution',
        feePctPerSide: .055, slippageBpsPerSide: 2, fundingIncluded: false, actualAccountFeesVerified: false,
        effectiveParams: result.params, executionDiagnostics: result.diagnostics?.execution,
        note: 'Fixed archived parameters on current incomplete mutable caches using current legacy engine. NOT exact reproduction, corrected 730-day backtest, independent validation or executable profit.'};
      save(symbol + '-' + strategy + '-forensic-trades.json', result.tradeList);
    }
    rows.push(row);
  }
  save('legacy-recheck.json', {at: new Date().toISOString(), paperOnly: true, optimizerRan: false,
    researchScopeException: 'Only the three explicitly requested archived XRP/BNB configurations; no new search', rows});
}
function breakout() {
  const study = require('./btc_fixed_study');
  const {engine, p, job, input, dir} = study.load('4h');
  if (input.to !== Date.parse('2025-10-06T00:00:00Z') / 1000 || input.provenance.source !== 'bybit_spot') throw Error('Development scope mismatch');
  const original = read(path.join(dir, 'report.json'));
  if (p.hash(original) !== read(path.join(dir, 'report.receipt.json')).hash) throw Error('Original result receipt mismatch');
  p.validateBars(input.execution, 300, input.signals[0].time, input.to);
  p.validateBars(input.signals, 14400, input.signals[0].time, input.to);
  const bt = require(path.join(engine, 'core/backtest'));
  const ids = ['Btc4hSimpleBreakoutBaselineV1', 'Btc4hSimpleTrendBaselineV1', 'Btc4hRegimeAdaptiveV2:2.2:2:baseline'];
  const scenarios = [{id: 'base', cost: 1, delay: 0}, {id: 'double-cost', cost: 2, delay: 0}, {id: 'one-bar-delay', cost: 1, delay: 1}];
  save('breakout-plan.json', {paperOnly: true, developmentOnly: true, from: input.from, to: input.to,
    inputHash: p.hash(input), engineCodeHash: job.codeHash, ids, scenarios,
    selection: 'Descriptive audit of previously inspected breakout, simple trend and one fixed adaptive control; no tuning or fresh validation',
    costs: {spotFeePctPerSide: .1, slippageBpsPerSide: 2, accountFeesVerified: false},
    riskPct: .0025, maxCashExposurePct: 100});
  const rows = [];
  for (const id of ids) for (const scenario of scenarios) {
    const candidate = job.candidates.find(c => c.id === id);
    if (!candidate) throw Error('Missing frozen candidate');
    console.log('Frozen BTC replay: ' + id + ' / ' + scenario.id);
    const result = bt.runBacktestOnCandles({source: 'bybit_spot', symbol: 'BTCUSDT', strategy: candidate.strategy,
      interval: '4h', executionInterval: '5m', candles: input.signals, executionCandles: input.execution,
      regimeCandles: [], tradeStartTime: input.from,
      params: {...candidate.params, strictResearch: true, shortMode: false, reversionDirection: 'long',
        accountEquity: 10000, riskPct: .0025, maxPositionPct: 100, maxNotional: 10000, fillModel: 'next-open',
        feePct: .1 * scenario.cost, slippagePct: .02 * scenario.cost, entryDelayBars: scenario.delay}});
    const costs = economics(result), old = original.results.find(r => r.id === id);
    if (scenario.id === 'base' && (result.tradeList.length !== old.continuous.trades || Math.abs(costs.netPct - old.continuous.returnPct) > .0001)) throw Error('Base result does not reproduce');
    if (Math.abs(costs.curveMinusLedgerCurrency) > .02 || result.tradeList.some(t => t.entrySignalTime < input.from || t.entryFillTime <= t.entrySignalTime || t.exitFillTime < t.entryFillTime || t.exitFillTime >= input.to)) throw Error('Strict replay invariant failed');
    const row = {id, scenario: scenario.id, ...costs, baseReproduced: scenario.id === 'base',
      exposurePct: result.exposurePct, blockerCounts: result.diagnostics?.blockerCounts,
      byExitYear: attribution(result.tradeList, t => new Date(t.exitFillTime * 1000).getUTCFullYear()),
      byExitReason: attribution(result.tradeList, t => t.exitReason), concentration: concentration(result.tradeList),
      originalWindowSummary: scenario.id === 'base' ? old.summary : null,
      originalUncertainty: scenario.id === 'base' ? old.uncertainty : null};
    rows.push(row);
    save(id.replace(/:/g, '-') + '-' + scenario.id + '-trades.json', result.tradeList);
  }
  save('breakout-results.json', {at: new Date().toISOString(), symbol: 'BTCUSDT', market: 'spot', paperOnly: true,
    from: input.from, to: input.to, reservedHoldoutConsumed: false, candidatesReset: false,
    limitations: ['Reused historical development, not independent validation.', 'Comparing different rule families does not isolate causal value of any single filter.',
      'Trade-year and exit attribution are descriptive; deleting winners does not simulate alternate position paths.',
      'OHLC cannot establish actual fills, queue priority or order-book capacity. Gross is before fees/slippage on the costed run position path, not a separately resized zero-cost account.'], rows});
}
function main(command) {
  if (process.env.ZGUA_LOCAL_ONLY !== '1') throw Error('ZGUA_LOCAL_ONLY=1 required');
  if (!['legacy', 'breakout'].includes(command)) throw Error('Use legacy or breakout');
  fs.mkdirSync(OUT, {recursive: true});
  const marker = path.join(OUT, command + '.attempt.json');
  fs.writeFileSync(marker, JSON.stringify({at: new Date().toISOString(), sourceHash: hash(fs.readFileSync(__filename))}), {flag: 'wx'});
  if (command === 'legacy') legacy(); else breakout();
  console.log('Saved isolated ' + command + ' audit in ' + OUT);
}
if (require.main === module) { try { main(process.argv[2]); } catch (e) { console.error(e.stack); process.exitCode = 1; } }
module.exports = {coverage, economics, concentration, attribution};
