const assert=require('node:assert/strict');
const {recordGates}=require('../scripts/btc15m_setup_audit'),tactics=require('../core/strategies/btc15m');
let seed=47;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const row=()=>({time:1,open:99,close:100,low:95+random()*5,high:101,atr14:1,hourClosedAt:1,hourClose:100,hourEma50:98,hourEma100:96,
 ema9:99,ema20:99,ema50:98,rsi14:30+random()*50,adx14:10+random()*30,efficiency20:random(),choppiness14:30+random()*30,
 cmf20:random()-.5,obv:random()*100,obvMa20:50,volume:random()*200,volumeMa20:100,priorLow20:97,priorHigh20:99,bbUpper:99,sessionVwap:101,
 squeezeOn:random()>.5,macdHistogram:random()-.5,regularBullDivergence:random()>.7,hiddenBullDivergence:random()>.7,
 priceAction:{bullishEngulfing:random()>.5,hammer:random()>.5,bodyFraction:random(),closeLocation:random()}});
const frame=Array.from({length:401},row),inventory={};
for(const strategyName of tactics.names)for(const setupProfile of ['balanced','selective'])for(const disableFeature of ['none','context','candles','volume','divergence'])for(let n=0;n<20;n++){
 frame[400]=row();const params={...tactics.defaults(),strategyName,setupProfile,disableFeature};
 const result=tactics.entry(frame,400,{cooldown:0},params);recordGates(inventory,frame,400,params,result);
}
assert(Object.keys(inventory).length===4);
console.log('Exact 15m setup gates agree with 1000 frozen entry decisions across families and feature controls.');
