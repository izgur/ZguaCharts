function create(revised,timeframe){
  const names=[`Btc${timeframe}SimpleTrendBaselineV1`,`Btc${timeframe}SimpleBreakoutBaselineV1`];
  const baseline=name=>names.includes(name),warmup=timeframe==='4h'?600:400;
  function entry(frame,i,state,params){
    if(!baseline(params.strategyName))return revised.entry(frame,i,state,params);
    const b=frame[i],a=frame[i-1],blockers=[];
    if(i<warmup||!a||!(b.atr14>0)||!Number.isFinite(b.ema200))blockers.push('warmupMissing');
    if(state.position||state.pendingEntry)blockers.push('alreadyInPosition');
    if(state.cooldown>0)blockers.push('cooldownBlocked');
    if(blockers.length)return {passed:false,side:'long',blockers};
    const passed=params.strategyName===names[0]
      ? b.ema50>b.ema200&&a.close<=a.ema20&&b.close>b.ema20
      : Number.isFinite(b.priorHigh20)&&b.close>b.priorHigh20;
    if(!passed)blockers.push('simpleBaselineNotConfirmed');
    return {passed:!blockers.length,side:'long',blockers};
  }
  function exit(frame,i,position,params){
    if(!baseline(params.strategyName))return revised.exit(frame,i,position,params);
    const b=frame[i],held=i-position.entryIndex;
    if(held>=params.maxHoldBars)return {price:b.close,reason:`BTC ${timeframe} baseline time stop`,kind:'close-signal'};
    if(held<params.minHoldBars)return null;
    if(params.strategyName===names[0]&&b.close<b.ema50)return {price:b.close,reason:`BTC ${timeframe} baseline EMA50 exit`,kind:'close-signal'};
    if(params.strategyName===names[1]&&Number.isFinite(b.priorLow20)&&b.close<b.priorLow20)return {price:b.close,reason:`BTC ${timeframe} baseline Donchian20 exit`,kind:'close-signal'};
    return null;
  }
  const candidates=()=>[...revised.candidates(),...names.map(strategy=>({id:strategy,strategy,atrMultiplier:2.2,variant:0,
    params:{...revised.defaults(),atrMultiplier:2.2,initialStopAtrMultiplier:2.2,takeProfitAtr:5.5,setupProfile:'baseline'}}))];
  return {...revised,names:[...revised.names,...names],isStrategy:name=>revised.isStrategy(name)||baseline(name),entry,exit,candidates};
}
module.exports={create};
