const assert=require('node:assert/strict');
const path=require('path');
const {create}=require('../scripts/btc_revision_rules');
for(const timeframe of ['1h','4h']){
  const base=require(path.resolve(`reports/research-campaigns/btc-${timeframe}-priceaction-v1/engine/core/strategies/btc15m`));
  const rules=create(base,timeframe),n=timeframe==='1h'?401:601;
  assert.equal(rules.candidates().length,timeframe==='1h'?8:16);
  const bar={time:1696118400,open:100,close:110,low:105,high:111,atr14:2,hourClosedAt:1696118400,hourClose:120,hourEma50:115,hourEma100:100,
    ema9:108,ema20:106,ema50:103,ema50Old:100,rsi14:55,adx14:25,efficiency20:.4,choppiness14:30,
    priorHigh20:109,bbUpper:109,cmf20:.1,obv:200,obvMa20:100,volume:200,volumeMa20:100,macdHistogram:1,
    squeezeOn:false,priceAction:{bodyFraction:.8,closeLocation:.9,bullishEngulfing:true}};
  const frame=Array.from({length:n+1},(_,i)=>({...bar,time:bar.time+i*3600}));
  frame[n-1]={...frame[n-1],adx14:24,low:108};
  if(timeframe==='1h')frame[n-12].squeezeOn=true;
  else {frame[n].low=108;frame[n-3].low=104;}
  for(const candidate of rules.candidates()){
    const params={...candidate.params,strategyName:candidate.strategy,takerFeePct:.1,slippagePct:.02};
    const entry=rules.entry(frame,n,{},params);
    const originalWindow=timeframe==='1h'?8:2;
    if(params.setupWindow===originalWindow){
      assert.deepEqual(entry,base.entry(frame,n,{}, {...params,strategyName:candidate.strategy.replace(/V2$/,'V1')}));
      assert(!entry.passed,'The original confirmation window must reject an older setup.');
    }else assert(entry.passed,'The longer confirmation window must accept the causal older setup.');
  }
  const position={entryIndex:n-10,entryPrice:100,initialStopDistance:10};
  const params={...rules.defaults(),strategyName:rules.names[0],exitPolicy:'profit-structure'};
  frame[n]={...frame[n],close:103,ema9:104,ema20:104,ema50:90,regularBearDivergence:{observed:n}};
  assert.equal(rules.exit(frame,n,position,params),null,'Do not exit on a small divergence alone.');
  frame[n].close=106;frame[n].ema9=108;frame[n].ema20=107;
  assert(rules.exit(frame,n,position,params).reason.includes('bearish divergence'));
  frame[n].close=95;frame[n].ema50=100;frame[n].macdHistogram=-1;
  assert(rules.exit(frame,n,position,params).reason.includes('trend/momentum'),'Ignoring divergence must not suppress the hard trend failure.');
  assert(rules.exit(frame,n,{...position,entryIndex:n-50},params).reason.includes('time stop'));
  const before=JSON.stringify(frame);rules.entry(frame,n,{}, {...params,setupWindow:timeframe==='1h'?16:4});assert.equal(JSON.stringify(frame),before);
}
console.log('BTC revision: 24 fixed hypotheses; baseline equivalence, causal setup windows, conditional exits, trend/time exits and no frame mutation passed.');
