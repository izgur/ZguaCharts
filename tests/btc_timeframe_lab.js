const assert=require('node:assert/strict');
const fs=require('fs');
const path=require('path');
const {buildEngine,SETTINGS}=require('../scripts/btc_timeframe_lab');
const root=path.resolve('reports/research-campaigns');fs.mkdirSync(root,{recursive:true});
const folder=fs.mkdtempSync(path.join(root,'timeframe-adapter-test-'));
const original=require('../cli/research_btc_protocol'),before=original.codeHash();
for(const timeframe of ['1h','4h']){
  const settings=SETTINGS[timeframe],engine=path.join(folder,timeframe);buildEngine(engine,timeframe);
  assert.throws(()=>buildEngine(engine,timeframe),/never overwrite/);
  const p=require(path.join(engine,'core/research/btcProtocol'));
  const strategies=require(path.join(engine,'core/strategies/btc15m'));
  const indicators=require(path.join(engine,'core/indicators'));
  const backtest=require(path.join(engine,'core/backtest'));
  assert.equal(p.POLICY.signalSeconds,settings.seconds);
  assert.equal(p.POLICY.warmupSeconds,settings.seconds*settings.warmup);
  assert.equal(p.candidates().length,20);
  assert(p.candidates().every(c=>c.strategy.startsWith('Btc'+timeframe)));
  assert.equal(p.POLICY.minTrades,100);assert.equal(p.POLICY.feePct,0.1);
  const start=Date.UTC(2023,0,1)/1000;
  const lower=Array.from({length:(settings.warmup+80)*settings.seconds/300},(_,i)=>{
    const c=30000+i*.03+Math.sin(i/100)*50;
    return {time:start+i*300,open:c-2,high:c+5,low:c-5,close:c,volume:100+i%30};
  });
  const bars=p.aggregate(lower,settings.seconds),frame=indicators.buildIndicatorFrame(bars,{}),full=strategies.enrich(frame);
  for(const n of [settings.warmup-1,settings.warmup+1,settings.warmup+50])assert.deepEqual(strategies.enrich(frame.slice(0,n)),full.slice(0,n));
  assert(full.every(b=>b.hourClosedAt===null||b.hourClosedAt<=b.time));
  assert.equal(full[settings.contextBars].hourClosedAt,start+settings.context);
  assert.equal(full[settings.contextBars-1].hourClosedAt,null);
  for(const strategy of strategies.names){
    const options={source:'bybit_spot',symbol:'BTCUSDT',strategy,interval:timeframe,executionInterval:'5m',candles:bars,executionCandles:lower,
      tradeStartTime:bars[settings.warmup].time,customEntry:(f,i)=>({passed:i===settings.warmup+10,side:'long',blockers:[]}),
      params:{...strategies.defaults(),strictResearch:true,feePct:0.1,slippagePct:0.02}};
    const result=backtest.runBacktestOnCandles(options);
    assert.equal(result.tradeList.length,1);
    assert(result.tradeList[0].entryFillTime>result.tradeList[0].entrySignalTime);
    assert.throws(()=>backtest.runBacktestOnCandles({...options,interval:'15m'}),/restricted/);
    assert.throws(()=>backtest.runBacktestOnCandles({...options,symbol:'ETHUSDT'}),/restricted/);
    assert.throws(()=>backtest.runBacktestOnCandles({...options,executionCandles:lower.slice(1)}),/coverage/);
  }
}
assert.equal(original.codeHash(),before,'The running 15m code must remain untouched.');
console.log('BTC 1h/4h: 40 configurations, closed context, causal prefix checks, strict 5m execution, scope and unchanged 15m hash passed.');
