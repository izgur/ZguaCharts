const finite=Number.isFinite;
function regime(b){
 if(![b.hourClose,b.hourEma50,b.hourEma100].every(finite))return 'unknown';
 if(b.hourClose>b.hourEma50&&b.hourEma50>b.hourEma100)return 'bullish';
 if(b.hourClose<b.hourEma100&&b.hourEma50<b.hourEma100)return 'bearish';
 return 'ranging';
}
function features(frame,i,level=null){
 const b=frame[i],atr=b.atr14,prior=frame.slice(Math.max(0,i-20),i);
 const levels=[];
 for(let k=Math.max(2,i-50);k<=i-2;k++)if(frame.slice(k-2,k+3).every((q,j)=>j===2||frame[k].high>q.high)&&frame[k].high>b.close)levels.push(frame[k].high);
 return {regime:regime(b),atrBps:atr>0?atr/b.close*10000:null,
  extensionAtr:atr>0?(b.close-b.ema20)/atr:null,rangeAtr:atr>0?(b.high-b.low)/atr:null,
  volumeRatio:b.volumeMa20>0?b.volume/b.volumeMa20:null,
  nearestResistanceAtr:levels.length&&atr>0?(Math.min(...levels)-b.close)/atr:null,
  prior20ReturnPct:prior.length===20?(b.close/prior[0].close-1)*100:null,
  breakoutLevel:level,close:b.close};
}
function geometry(kind,frame,i){
 const b=frame[i],a=frame[i-1];let anchor=null;
 if(kind==='breakout-retest'){
  for(let k=i-1;k>=Math.max(1,i-4);k--){const q=frame[k];
   if(finite(q.priorHigh20)&&q.close>q.priorHigh20&&frame[k-1].close<=q.priorHigh20&&q.close>q.open){anchor={index:k,level:q.priorHigh20};break;}
  }
  return {anchor,pattern:!!anchor&&b.low<=anchor.level+.25*b.atr14&&b.close>anchor.level};
 }
 const touched=frame.slice(Math.max(0,i-4),i+1).some(q=>q.low<=q.ema20&&q.close>=q.ema50);
 return {anchor:null,pattern:touched&&b.close>b.ema20&&b.close>a.high&&b.close>b.open};
}
function decision(kind,frame,i,state,params){
 if(!['breakout-retest','pullback-continuation'].includes(kind))throw Error('Unknown entry-location hypothesis');
 const b=frame[i];
 if(i<400||!b||!b.priceAction||![b.atr14,b.ema20,b.ema50,b.hourClosedAt].every(finite)||!(b.atr14>0)||b.hourClosedAt>b.time)return {passed:false,side:'long',blockers:['warmupMissing'],pattern:false};
 const g=geometry(kind,frame,i),context=regime(b),gates={pattern:g.pattern};
 if(kind==='breakout-retest'){
  const q=g.anchor&&frame[g.anchor.index];
  gates.context=context!=='bearish'&&context!=='unknown';
  gates.recentSqueeze=!!q&&frame.slice(Math.max(0,g.anchor.index-8),g.anchor.index).some(x=>x.squeezeOn);
  gates.breakoutVolume=!!q&&q.volumeMa20>0&&q.volume>=q.volumeMa20*1.2;
  gates.rejectionCandle=b.close>b.open&&b.priceAction.closeLocation>=.65;
  gates.entryLocation=!!g.anchor&&b.close-g.anchor.level<=.75*b.atr14;
 }else{
  gates.context=context==='bullish';gates.trend=b.ema20>b.ema50&&b.close>b.ema50;
  gates.range=b.high-b.low<=1.5*b.atr14;
  gates.entryLocation=b.close-b.ema20<=b.atr14;
  gates.volume=b.volumeMa20>0&&b.volume>=.8*b.volumeMa20;
 }
 const costs=2*(Number(params.takerFeePct??params.feePct??.1)+Number(params.slippagePct??.02));
 gates.rewardAfterCosts=100*b.atr14*params.takeProfitAtr/b.close>=costs*params.minRewardCostMultiple;
 const blockers=Object.keys(gates).filter(key=>!gates[key]);
 if(state.position||state.pendingEntry)blockers.push('alreadyInPosition');
 if(state.cooldown>0)blockers.push('cooldownBlocked');
 return {passed:!blockers.length,side:'long',blockers,gates,pattern:g.pattern,setupFamily:kind,
  features:features(frame,i,g.anchor?.level??null),anchorTime:g.anchor?frame[g.anchor.index].time:null};
}
function failedBreakout(trade,signal,signals){
 const level=signal?.features?.breakoutLevel;if(!finite(level))return null;
 // Retrospective outcome only, never supplied to an entry decision.
 const after=signals.filter(b=>b.time>=trade.entryFillTime&&b.time+900<=Math.min(trade.exitFillTime,trade.entryFillTime+4*900));
 const lost=after.find(b=>b.close<level);
 return {lostWithinFourClosedBars:lost?true:after.length===4?false:null,firstLostAt:lost?lost.time+900:null,observedBars:after.length,censored:!lost&&after.length<4};
}
module.exports={regime,features,geometry,decision,failedBreakout};
