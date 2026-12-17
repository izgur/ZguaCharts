const {features,regime}=require('./btc15m_entry_rules');
function decision(kind,frame,i,state,params){
 if(!['volume-continuation','failed-breakdown-reclaim'].includes(kind))throw Error('Unknown V4 hypothesis');
 const b=frame[i],a=frame[i-1];
 if(i<400||!b?.priceAction||![b.atr14,b.ema20,b.ema50,b.priorHigh20,b.priorLow20,b.hourClosedAt].every(Number.isFinite)||!(b.atr14>0)||b.hourClosedAt>b.time)return {passed:false,side:'long',pattern:false,blockers:['warmupOrContextMissing']};
 const context=regime(b),gates={},c=b.priceAction;
 let level;
 if(kind==='volume-continuation'){
  level=b.priorHigh20;
  gates.pattern=b.close>level&&a.close<=level&&b.close>b.open;
  gates.context=context==='bullish';
  gates.volume=b.volumeMa20>0&&b.volume>=2*b.volumeMa20;
  gates.acceptance=c.closeLocation>=.8&&c.bodyFraction>=.5;
  gates.trend=b.ema20>b.ema50&&b.close>b.ema50;
 }else{
  level=b.priorLow20;
  gates.pattern=b.low<level&&b.close>level&&b.close>b.open;
  gates.context=context==='bullish'||context==='ranging';
  gates.volume=b.volumeMa20>0&&b.volume>=1.5*b.volumeMa20;
  gates.acceptance=c.closeLocation>=.75&&b.close>a.close;
  gates.boundedSweep=level-b.low<=b.atr14;
 }
 const roundTrip=2*(Number(params.takerFeePct??params.feePct??.1)+Number(params.slippagePct??.02));
 gates.rewardAfterCosts=100*b.atr14*params.takeProfitAtr/b.close>=roundTrip*params.minRewardCostMultiple;
 const blockers=Object.keys(gates).filter(k=>!gates[k]);
 if(state.position||state.pendingEntry)blockers.push('alreadyInPosition');if(state.cooldown>0)blockers.push('cooldownBlocked');
 return {passed:!blockers.length,side:'long',pattern:gates.pattern,gates,blockers,features:features(frame,i,level),setupFamily:kind};
}
module.exports={decision};
