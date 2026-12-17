function create(base,timeframe){
  const names=timeframe==='1h'?['Btc1hSqueezeExpansionV2']:['Btc4hTrendPullbackV2','Btc4hRegimeAdaptiveV2'];
  const warmup=timeframe==='4h'?600:400;
  const defaults=()=>({...base.defaults(),setupWindow:timeframe==='1h'?8:2,exitPolicy:'baseline'});
  function entry(frame,i,state,params){
    const mapped={...params,strategyName:params.strategyName.replace(/V2$/,'V1')};
    if(params.setupWindow===(timeframe==='1h'?8:2))return base.entry(frame,i,state,mapped);
    const b=frame[i],a=frame[i-1],c=b.priceAction,blockers=[];
    if(i<warmup||!c||!(b.atr14>0)||b.hourClosedAt===null)blockers.push('warmupMissing');
    if(state.position||state.pendingEntry)blockers.push('alreadyInPosition');
    if(state.cooldown>0)blockers.push('cooldownBlocked');
    if(blockers.length)return {passed:false,side:'long',blockers};
    const roundTrip=2*(Number(params.takerFeePct||0)+Number(params.slippagePct||0));
    if(100*b.atr14*params.takeProfitAtr/b.close<roundTrip*params.minRewardCostMultiple)blockers.push('rewardTooSmallAfterCosts');
    const strict=params.setupProfile==='selective',off=key=>params.disableFeature===key;
    const bullish=b.hourClose>b.hourEma50&&b.hourEma50>b.hourEma100,bear=b.hourClose<b.hourEma100&&b.hourEma50<b.hourEma100;
    const adaptive=params.strategyName.includes('Adaptive');
    if(adaptive&&!(b.adx14>=22&&b.efficiency20>=.2))return base.entry(frame,i,state,mapped);
    let passed;
    if(timeframe==='1h')passed=(off('context')||!bear)&&frame.slice(Math.max(0,i-params.setupWindow),i).some(x=>x.squeezeOn)&&
      b.close>b.priorHigh20&&b.close>b.bbUpper&&b.close>b.ema50&&(off('candles')||(c.bodyFraction>=(strict?.65:.5)&&c.closeLocation>=.75))&&
      (off('volume')||b.volume>=b.volumeMa20*(strict?1.5:1.2))&&b.adx14>a.adx14&&b.macdHistogram>0;
    else passed=(off('context')||bullish)&&b.ema20>b.ema50&&b.close>b.ema50&&
      frame.slice(Math.max(0,i-params.setupWindow+1),i+1).some(x=>x.low<=x.ema20)&&b.close>b.ema20&&b.rsi14>=45&&b.rsi14<70&&b.adx14>=(strict?22:16)&&
      b.efficiency20>=.15&&(off('candles')||c.bullishEngulfing||c.hammer||(b.close>b.open&&c.bodyFraction>=.5&&c.closeLocation>=.7))&&
      (off('volume')||(b.cmf20>=-.03&&b.obv>=b.obvMa20&&b.volume>=b.volumeMa20*(strict?1.1:.8)));
    if(!passed)blockers.push(timeframe==='1h'?'squeezeSetupNotConfirmed':'trendSetupNotConfirmed');
    return {passed:!blockers.length,side:'long',blockers};
  }
  function exit(frame,i,position,params){
    const mapped={...params,strategyName:params.strategyName.replace(/V2$/,'V1')};
    let result=base.exit(frame,i,position,mapped);
    if(params.exitPolicy==='profit-structure'&&result?.reason.includes('confirmed bearish divergence')){
      const b=frame[i],gain=(b.close-position.entryPrice)/position.initialStopDistance;
      if(!(gain>=.5&&b.close<b.ema20))result=base.exit(frame,i,position,{...mapped,disableFeature:'divergence'});
    }
    return result&&{...result,reason:result.reason+' [V2 '+params.exitPolicy+']'};
  }
  function candidates(){return names.flatMap(strategy=>[2.2,3].flatMap(atrMultiplier=>(timeframe==='1h'?[8,16]:[2,4]).flatMap((setupWindow,windowIndex)=>['baseline','profit-structure'].map((exitPolicy,exitIndex)=>({
    id:`${strategy}:${atrMultiplier}:${setupWindow}:${exitPolicy}`,strategy,atrMultiplier,variant:windowIndex*2+exitIndex,
    params:{...defaults(),atrMultiplier,initialStopAtrMultiplier:atrMultiplier,takeProfitAtr:atrMultiplier*2.5,setupProfile:'selective',setupWindow,exitPolicy}
  })))));}
  return {...base,names,isStrategy:name=>names.includes(name),defaults,entry,exit,candidates};
}
module.exports={create};
