function setupGates(frame,i,params,family){
 const b=frame[i],a=frame[i-1],c=b.priceAction,off=k=>params.disableFeature===k,strict=params.setupProfile==='selective';
 const bullish=b.hourClose>b.hourEma50&&b.hourEma50>b.hourEma100;
 const bear=b.hourClose<b.hourEma100&&b.hourEma50<b.hourEma100;
 const candle=off('candles')||c.bullishEngulfing||c.hammer||(b.close>b.open&&c.bodyFraction>=.5&&c.closeLocation>=.7);
 const flow=off('volume')||(b.cmf20>=-.03&&b.obv>=b.obvMa20&&b.volume>=b.volumeMa20*(strict?1.1:.8));
 if(family==='trend')return {context:off('context')||bullish,trend:b.ema20>b.ema50&&b.close>b.ema50,
  reclaim:(a.low<=a.ema20||b.low<=b.ema20)&&b.close>b.ema20,rsi:b.rsi14>=45&&b.rsi14<70,
  adx:b.adx14>=(strict?22:16),efficiency:b.efficiency20>=.15,candle,flow};
 if(family==='squeeze')return {context:off('context')||!bear,recentSqueeze:frame.slice(Math.max(0,i-8),i).some(x=>x.squeezeOn),
  breakout:b.close>b.priorHigh20&&b.close>b.bbUpper&&b.close>b.ema50,candle:off('candles')||(c.bodyFraction>=(strict?.65:.5)&&c.closeLocation>=.75),
  volume:off('volume')||b.volume>=b.volumeMa20*(strict?1.5:1.2),adxRising:b.adx14>a.adx14,momentum:b.macdHistogram>0};
 if(family==='sweep')return {context:off('context')||!bear,sweep:b.priorLow20!==null&&b.low<b.priorLow20&&b.close>b.priorLow20,
  belowVwap:b.close<b.sessionVwap,rangeRegime:b.adx14<=(strict?23:28)&&b.choppiness14>=45,
  closeLocation:off('candles')||c.closeLocation>=.65,candle,flow,divergence:!strict||off('divergence')||!!b.regularBullDivergence};
 if(family==='divergence')return {context:off('context')||!bear,
  divergence:off('divergence')||!!b.regularBullDivergence||(bullish&&!!b.hiddenBullDivergence),
  reclaim:b.close>b.ema9,rsi:b.rsi14>a.rsi14&&b.rsi14<65,candle,flow};
 throw Error('Unknown setup family');
}
function recordGates(inventory,frame,i,params,result){
 if(!result.setupFamily)return;
 const gates=setupGates(frame,i,params,result.setupFamily),failed=Object.keys(gates).filter(k=>!gates[k]);
 if((failed.length===0)===(result.blockers||[]).includes(result.setupFamily+'SetupNotConfirmed'))throw Error('Diagnostic gates diverge from frozen entry logic');
 const row=inventory[result.setupFamily]||(inventory[result.setupFamily]={evaluated:0,allPassed:0,pass:{},soleBlocker:{}});
 row.evaluated++;row.allPassed+=Number(!failed.length);
 for(const [key,value]of Object.entries(gates))row.pass[key]=(row.pass[key]||0)+Number(!!value);
 if(failed.length===1)row.soleBlocker[failed[0]]=(row.soleBlocker[failed[0]]||0)+1;
}
module.exports={setupGates,recordGates};
