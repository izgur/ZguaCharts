const assert=require('node:assert/strict');
const path=require('path');
for(const timeframe of ['1h','4h']){
  const dir=path.resolve(`reports/research-campaigns/btc-${timeframe}-priceaction-v2`),engine=path.join(dir,'engine');
  const cli=require(path.join(engine,'cli/research_btc_protocol')),p=require(path.join(engine,'core/research/btcProtocol'));
  const backtest=require(path.join(engine,'core/backtest')),old=process.cwd();process.chdir(engine);
  try{
    const dataset=cli.loadDataset(dir),from=dataset.manifest.windows.developmentStart,to=from+86400*30;
    for(const strategy of [...new Set(p.candidates().map(c=>c.strategy))]){
      const candidate=p.candidates().find(c=>c.strategy===strategy&&c.params.exitPolicy==='profit-structure');
      const candles=dataset.signals.filter(b=>b.time>=from-p.POLICY.warmupSeconds&&b.time<to),lower=dataset.execution.filter(b=>b.time>=candles[0].time&&b.time<to);
      const opts={source:'bybit_spot',symbol:'BTCUSDT',strategy,interval:timeframe,executionInterval:'5m',candles,executionCandles:lower,tradeStartTime:from,
        customEntry:(f,i)=>({passed:f[i].time===from+86400,side:'long',blockers:[]}),
        params:{...candidate.params,strictResearch:true,accountEquity:10000,riskPct:.0025,maxPositionPct:100,maxNotional:10000,fillModel:'next-open',feePct:.1,slippagePct:.02}};
      const r=backtest.runBacktestOnCandles(opts);assert.equal(r.tradeList.length,1);
      const t=r.tradeList[0];assert(t.entryFillTime>t.entrySignalTime);assert(t.exitFillTime>=t.entryFillTime);assert(t.feePaid>0);
      assert(Math.abs(r.equityCurve.at(-1).equity-(10000+t.netPnl))<.02);
      assert.throws(()=>backtest.runBacktestOnCandles({...opts,symbol:'ETHUSDT'}),/restricted/);
      assert.throws(()=>backtest.runBacktestOnCandles({...opts,executionCandles:lower.slice(1)}),/coverage/);
    }
  }finally{process.chdir(old);}
}
console.log('Frozen V2 engines: strict BTC scope, real fills, chronology, modeled costs, cash reconciliation and missing-coverage rejection passed.');
