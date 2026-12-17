'use strict';
const BREAKOUT='Btc4hPlan1BreakoutControlV1', MOMENTUM='Btc4hPlan1Momentum28dV1';
const SPECS=Object.freeze([
 {id:'Btc4hRsiRecovery30HistoryV1',family:'rsi',threshold:30,definition:'RSI14 crosses upward through30 while close>EMA200; discretionary exit RSI14>=50'},
 {id:'Btc4hRsiRecovery40HistoryV1',family:'rsi',threshold:40,definition:'RSI14 crosses upward through40 while close>EMA200; discretionary exit RSI14>=50'},
 {id:'Btc4hBandReentry20HistoryV1',family:'band',period:20,definition:'Close crosses back above its20-close lower2-population-SD band; exit at rolling mean'},
 {id:'Btc4hBandReentry40HistoryV1',family:'band',period:40,definition:'Close crosses back above its40-close lower2-population-SD band; exit at rolling mean'},
 {id:'Btc4hMaTransition20x50HistoryV1',family:'ma',fast:'ema20',slow:'ema50',definition:'EMA20 crosses above EMA50; discretionary exit EMA20<=EMA50'},
 {id:'Btc4hMaTransition50x200HistoryV1',family:'ma',fast:'ema50',slow:'ema200',definition:'EMA50 crosses above EMA200; discretionary exit EMA50<=EMA200'}
].map(s=>Object.freeze({...s,control:MOMENTUM,mechanism:s.family})));
function band(frame,i,n){
 if(i<n-1)return null;const rows=frame.slice(i-n+1,i+1);if(rows.length!==n||rows.some(b=>!b||!Number.isFinite(b.close)))throw Error('Missing band feature');
 const mean=rows.reduce((s,b)=>s+b.close,0)/n,variance=rows.reduce((s,b)=>s+(b.close-mean)**2,0)/n;
 return {mean,lower:mean-2*Math.sqrt(variance)};
}
function condition(frame,i,s){const a=frame[i-1],b=frame[i];if(!a||!b)throw Error('Missing closed feature');
 if(s.family==='rsi'){if(![a.rsi14,b.rsi14,b.ema200,b.close].every(Number.isFinite))throw Error('Missing RSI feature');return a.rsi14<s.threshold&&b.rsi14>=s.threshold&&b.close>b.ema200;}
 if(s.family==='ma'){if(![a[s.fast],a[s.slow],b[s.fast],b[s.slow]].every(Number.isFinite))throw Error('Missing MA feature');return a[s.fast]<=a[s.slow]&&b[s.fast]>b[s.slow];}
 if(s.family==='band'){const x=band(frame,i-1,s.period),y=band(frame,i,s.period);return !!x&&!!y&&a.close<=x.lower&&b.close>y.lower;}
 throw Error('Unregistered family');
}
function create(parent){const bases=parent.candidates();for(const id of [BREAKOUT,MOMENTUM])if(!bases.some(b=>b.id===id))throw Error('Missing unchanged control');
 return {...parent,names:[...parent.names,...SPECS.map(s=>s.id)],isStrategy:n=>SPECS.some(s=>s.id===n)||parent.isStrategy(n),
 candidates:()=>[...bases,...SPECS.map(s=>{const c=bases.find(b=>b.id===s.control);return {...c,id:s.id,strategy:s.id,spec:s,params:{...c.params}};})],
 entry(frame,i,state,p){const s=SPECS.find(s=>s.id===p.strategyName);if(!s)return parent.entry(frame,i,state,p);
 const blockers=[];if(i<600||!frame[i]||!(frame[i].atr14>0)||!Number.isFinite(frame[i].ema200))blockers.push('warmupMissing');
 if(state.position||state.pendingEntry)blockers.push('alreadyInPosition');if(state.cooldown>0)blockers.push('cooldownBlocked');
 if(!blockers.length&&!condition(frame,i,s))blockers.push('registeredHistoryConditionFailed');return {passed:!blockers.length,side:'long',blockers};},
 exit(frame,i,pos,p){const s=SPECS.find(s=>s.id===p.strategyName);if(!s)return parent.exit(frame,i,pos,p);
 const b=frame[i],held=i-pos.entryIndex;if(!b||!Number.isFinite(b.close))throw Error('Missing closed exit feature');
 if(held>=p.maxHoldBars)return {price:b.close,reason:'BTC4h history fixed48-bar time exit',kind:'close-signal'};
 if(held<p.minHoldBars)return null;let exit;
 if(s.family==='rsi'){if(!Number.isFinite(b.rsi14))throw Error('Missing RSI exit');exit=b.rsi14>=50;}
 else if(s.family==='ma'){if(![b[s.fast],b[s.slow]].every(Number.isFinite))throw Error('Missing MA exit');exit=b[s.fast]<=b[s.slow];}
 else {const x=band(frame,i,s.period);if(!x)throw Error('Missing band exit');exit=b.close>=x.mean;}
 return exit?{price:b.close,reason:'BTC4h history '+s.family+' closed-signal exit',kind:'close-signal'}:null;
 }};
}
module.exports={BREAKOUT,MOMENTUM,SPECS,band,condition,create};
