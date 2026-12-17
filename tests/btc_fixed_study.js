const assert=require('node:assert/strict');
const path=require('path');
const {create}=require('../scripts/btc_fixed_baselines');
const {windows,build}=require('../scripts/btc_fixed_study');
const original=require('../cli/research_btc_protocol'),before=original.codeHash();
assert.deepEqual(windows(0,91*86400),[{from:0,to:90*86400},{from:90*86400,to:91*86400}]);
for(const timeframe of ['1h','4h']){
  const revised=require(path.resolve(`reports/research-campaigns/btc-${timeframe}-priceaction-v2/engine/core/strategies/btc15m`));
  const rules=create(revised,timeframe),n=timeframe==='4h'?601:401;
  assert.equal(rules.candidates().length,timeframe==='1h'?10:18);
  const frame=Array.from({length:n+1},()=>({open:100,close:110,ema20:105,ema50:108,ema200:100,atr14:2,priorHigh20:109,priorLow20:90}));
  frame[n-1]={...frame[n-1],close:104};
  for(const strategyName of rules.names.filter(name=>name.includes('Baseline'))){
    assert(rules.entry(frame,n,{}, {strategyName}).passed);
    assert(!rules.entry(frame,n,{position:{}},{strategyName}).passed);
    const copy=frame.map(b=>({...b}));copy[n].close=80;
    assert(!rules.entry(copy,n,{}, {strategyName}).passed);
    assert(rules.exit(copy,n,{entryIndex:n-3},{strategyName,minHoldBars:2,maxHoldBars:48}));
  }
  const engine=build(timeframe),p=require(path.join(engine,'core/research/btcProtocol')),backtest=require(path.join(engine,'core/backtest'));
  const start=Date.UTC(2021,8,23)/1000,step=p.POLICY.signalSeconds;
  const lower=Array.from({length:(n+60)*step/300},(_,i)=>{const c=30000+i*.02;return {time:start+i*300,open:c,high:c+10,low:c-10,close:c+1,volume:100};});
  const bars=p.aggregate(lower,step);
  for(const candidate of p.candidates().filter(c=>c.strategy.includes('Baseline'))){
    const result=backtest.runBacktestOnCandles({source:'bybit_spot',symbol:'BTCUSDT',strategy:candidate.strategy,interval:timeframe,executionInterval:'5m',candles:bars,executionCandles:lower,
      tradeStartTime:bars[n].time,customEntry:(f,i)=>({passed:i===n+2,side:'long',blockers:[]}),params:{...candidate.params,strictResearch:true,feePct:.1,slippagePct:.02}});
    assert.equal(result.tradeList.length,1);const t=result.tradeList[0];assert(t.feePaid>0);assert(t.entryFillTime>t.entrySignalTime);
    assert(Math.abs(10000+t.netPnl-result.equityCurve.at(-1).equity)<.02);
  }
}
assert.equal(original.codeHash(),before);
console.log('Fixed study: 28 configurations, simple baseline rules, 90-day/partial windows, strict 5m fills, costs/accounting and unchanged original engine passed.');
