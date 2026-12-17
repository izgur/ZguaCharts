const fs = require('fs');
const backtest = require('../core/backtest');

const campaign = JSON.parse(fs.readFileSync('reports/research-campaigns/15m-broad-causal-20261002.json'));
const rows = campaign.jobs.map(job => {
  const report = JSON.parse(fs.readFileSync(job.savedReport));
  const row = report.rows.find(row => !row.isActiveBaseline);
  return {job, report, row};
});

function coverage(candles, step) {
  let missing = 0, largestGapSeconds = 0;
  for (let i = 1; i < candles.length; i++) {
    const gap = candles[i].time - candles[i - 1].time;
    missing += Math.max(0, Math.round(gap / step) - 1);
    largestGapSeconds = Math.max(largestGapSeconds, gap);
  }
  return {count: candles.length, first: candles[0]?.time, last: candles.at(-1)?.time,
    missing, largestGapSeconds};
}

const cacheCoverage = {};
for (const symbol of ['BTCUSDT', 'ETHUSDT', 'BNBUSDT']) {
  cacheCoverage[symbol] = {};
  for (const interval of ['15m', '5m']) {
    const file = `.research-cache/bybit_${symbol}_${interval}.json`;
    cacheCoverage[symbol][interval] = coverage(JSON.parse(fs.readFileSync(file)), interval === '15m' ? 900 : 300);
  }
}

// Fixed-parameter forensic replay, not a search; caches are mutable, not original snapshots.
const selected = rows.find(x => x.row.strategy === 'BreakoutRetestV2' && x.row.symbol === 'ETHUSDT');
const end = Date.parse(selected.report.timings.startedAt) / 1000;
const start = end - 730 * 86400;
const load = (symbol, interval) => JSON.parse(fs.readFileSync(`.research-cache/bybit_${symbol}_${interval}.json`))
  .filter(row => row.time >= start && row.time <= end);
const options = {source: 'bybit', symbol: 'ETHUSDT', interval: '15m', executionInterval: '5m',
  strategy: selected.row.strategy, params: {...selected.row.params,feePct:0.055,slippagePct:0.02}, feePct: 0.055, slippagePct: 0.02,
  candles: load('ETHUSDT', '15m'), executionCandles: load('ETHUSDT', '5m'), regimeCandles: load('BTCUSDT', '4h')};
const result = backtest.runBacktestOnCandles(options);
const initial = Number(result.params?.accountEquity || 10000);
const trades = result.tradeList || [];
const negatives = result.equityCurve.filter(point => point.equity < 0);
const grossWins = trades.reduce((sum, t) => sum + Math.max(0, t.netPnl || 0), 0);
const grossLosses = trades.reduce((sum, t) => sum + Math.max(0, -(t.netPnl || 0)), 0);
const output = {
  generatedAt: new Date().toISOString(), scope: 'Historical audit only; future searches BTCUSDT only.',
  candidateBacktests: rows.reduce((sum, x) => sum + Number(x.report.timings.evaluatedCandidateBacktests || 0), 0),
  selectedConfigurations: rows.length,
  drawdownsAbove100: rows.filter(x => x.row.maxDrawdownPct > 100).map(x => ({strategy:x.row.strategy,symbol:x.row.symbol,drawdown:x.row.maxDrawdownPct})),
  stabilityCounts: rows.reduce((out, x) => { const key=x.row.walkForward?.status || 'NOT_CHECKED'; out[key]=(out[key]||0)+1; return out; }, {}),
  cacheCoverage,
  replay: {caveat:'Current mutable cache, not exact original input. No optimization performed.',
    strategy:options.strategy,symbol:options.symbol,signal:coverage(options.candles,900),execution:coverage(options.executionCandles,300),
    originalReturn:selected.row.totalReturnPct,originalDrawdown:selected.row.maxDrawdownPct,
    returnPct:result.totalReturn,drawdown:result.maxDrawdown,negativeEquityPoints:negatives.length,
    minimumEquity:Math.min(...result.equityCurve.map(p=>p.equity)),firstNegative:negatives[0],
    maximumTradeNotional:Math.max(0,...trades.map(t=>t.notional||0)),initialEquity:initial,
    reportedProfitFactor:result.profitFactor,currencyProfitFactor:grossLosses?grossWins/grossLosses:null,
    finalCurveEquity:result.equityCurve.at(-1)?.equity,
    reconciledClosedEquity:initial+trades.reduce((sum,t)=>sum+Number(t.netPnl||0),0),
    lastTrade:trades.at(-1),
    executionDiagnostics:result.diagnostics?.execution,params:result.params},
  findings:[
    'Four slices reuse full-history optimized parameters: not untouched out-of-sample validation.',
    'Replacement eligibility is annotated before stability and cost-stress results are attached.',
    'Execution context accepts incomplete 5m coverage and missing execution fill falls back to signal candles.',
    'Position sizing defaults allow 100000 notional against 10000 starting equity, without a mandatory cash exposure cap.',
    'Negative marked equity produces drawdowns above 100; the simulation does not enforce insolvency or liquidation.',
    'Once lower-timeframe execution is globally active, signal-bar stops are disabled even outside execution coverage.',
    'Profit factor percentage contributions use constant initial equity, so their ratio agrees with currency PnL (not a confirmed anomaly).',
    'Final forced-close costs are not generally written back into the final equity point.',
    'Live caches are mutable; original candle snapshots and exact date ranges are not embedded in batch reports.'
  ]
};
const target = 'reports/research-campaigns/15m-anomaly-audit-20261021.json';
fs.writeFileSync(target, JSON.stringify(output,null,2));
console.log(JSON.stringify({target,...output,replay:{...output.replay,params:undefined}},null,2));
