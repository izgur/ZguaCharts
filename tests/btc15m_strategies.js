const assert=require('assert');
const strategies=require('../core/strategies/btc15m');
const indicators=require('../core/indicators');
const backtest=require('../core/backtest');
const p=require('../core/research/btcProtocol');
const start=1696118400;
const lower=Array.from({length:1800},(_,i)=>{const c=30000+i*0.8+Math.sin(i/20)*120;return {time:start+i*300,open:c-10,high:c+30,low:c-30,close:c,volume:100+i%30};});
const bars=p.aggregate(lower,900),frame=indicators.buildIndicatorFrame(bars,{}),full=strategies.enrich(frame);
for(const n of [200,401,450,550]) {
  const prefix=strategies.enrich(frame.slice(0,n));
  assert.deepStrictEqual(prefix,full.slice(0,n),'price action, session VWAP, HTF and pivots must not repaint');
}
assert(full.every(b=>b.hourClosedAt===null||b.hourClosedAt<=b.time));
const reset=full.find((b,i)=>i&&Math.floor(b.time/86400)!==Math.floor(full[i-1].time/86400));
assert(Math.abs(reset.sessionVwap-(reset.high+reset.low+reset.close)/3)<1e-8);
assert(strategies.patterns({open:99,close:105,high:106,low:98},{open:104,close:100,high:105,low:99}).bullishEngulfing);
assert(strategies.patterns({open:104,close:103,high:105,low:95}).hammer);
assert(strategies.patterns({open:100,close:101,high:110,low:99}).shootingStar);
assert(strategies.patterns({open:100,close:100.01,high:110,low:90}).doji);

const sample=full.slice(0,402).map(b=>({...b})),i=401;
sample[i-1]={...sample[i-1],low:29900,ema20:30050,rsi14:40,adx14:18,squeezeOn:true};
sample[i]={...sample[i],open:30000,close:30150,low:29900,high:30160,atr14:100,
  ema9:30050,ema20:30050,ema50:30000,hourClose:31000,hourEma50:30500,hourEma100:30000,
  priorHigh20:30100,priorLow20:30000,bbUpper:30100,rsi14:50,adx14:25,efficiency20:0.4,choppiness14:55,
  macdHistogram:1,cmf20:0.1,obv:100,obvMa20:90,volume:200,volumeMa20:100,sessionVwap:30200,
  regularBullDivergence:{observed:400,pivot:397,previous:380,studies:['rsi14','macdHistogram']},
  priceAction:{bullishEngulfing:true,hammer:true,bodyFraction:0.8,closeLocation:0.9}};
for(const name of strategies.names) {
  const entry=strategies.entry(sample,i,{position:null,cooldown:0},{...strategies.defaults(),strategyName:name,takerFeePct:0.1,slippagePct:0.02});
  assert(entry.passed,`${name} must accept its explicitly constructed setup`);
}
sample[i].priceAction={bullishEngulfing:false,hammer:false,bodyFraction:0.1,closeLocation:0.5};
assert(!strategies.entry(sample,i,{},{...strategies.defaults(),strategyName:strategies.names[0]}).passed);
assert(strategies.entry(sample,i,{},{...strategies.defaults(),strategyName:strategies.names[0],disableFeature:'candles'}).passed);
for(const strategy of strategies.names) {
  const options={source:'bybit_spot',symbol:'BTCUSDT',strategy,interval:'15m',executionInterval:'5m',
    candles:bars,executionCandles:lower,tradeStartTime:bars[400].time,customEntry:(f,i)=>({passed:i===450,side:'long',blockers:[]}),
    params:{...strategies.defaults(),strictResearch:true,feePct:0.1,slippagePct:0.02}};
  const result=backtest.runBacktestOnCandles(options);
  assert(result.tradeList.length===1);
  assert(result.tradeList[0].entryFillTime>result.tradeList[0].entrySignalTime);
  assert.throws(()=>backtest.runBacktestOnCandles({...options,interval:'1h'}),/restricted/);
  assert.throws(()=>backtest.runBacktestOnCandles({...options,symbol:'ETHUSDT'}),/restricted/);
}
console.log(JSON.stringify({ok:true,newStrategies:strategies.names,prefixChecks:4,grid:strategies.candidates().length}));
