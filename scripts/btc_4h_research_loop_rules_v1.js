'use strict';
const crypto=require('node:crypto'),cache=new WeakMap();
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const BREAKOUT='Btc4hPlan1BreakoutControlV1',MOMENTUM='Btc4hPlan1Momentum28dV1';
function genome(g){const x={family:g.family,hold:g.hold,trend:g.trend};
 for(const k of {rsi:['period','threshold','exit'],band:['period','sd'],ma:['fast','slow'],channel:['lookback','exitLookback']}[g.family]||[])x[k]=g[k];
 if(Object.keys(g).some(k=>!Object.hasOwn(x,k))||!['none','above200'].includes(x.trend)||![12,24,48].includes(x.hold))throw Error('Invalid genome fields');
 let valid=false;
 if(x.family==='rsi')valid=[7,14,21].includes(x.period)&&[20,30,40,50].includes(x.threshold)&&[50,60,70].includes(x.exit)&&x.threshold<x.exit;
 if(x.family==='band')valid=[10,20,40,60].includes(x.period)&&[1.5,2,2.5].includes(x.sd);
 if(x.family==='ma')valid=[5,10,20,40].includes(x.fast)&&[50,100,200].includes(x.slow)&&x.fast<x.slow;
 if(x.family==='channel')valid=[10,20,40,80].includes(x.lookback)&&[5,10,20].includes(x.exitLookback)&&x.exitLookback<=x.lookback;
 if(!valid)throw Error('Unregistered genome');return x;
}
function key(g){return hash(genome(g));}function id(g){return 'Btc4hSearch'+g.family[0].toUpperCase()+g.family.slice(1)+'V1_'+key(g).slice(0,16);}
function space(){const a=[];for(const hold of [12,24,48])for(const trend of ['none','above200']){
 for(const period of [7,14,21])for(const threshold of [20,30,40,50])for(const exit of [50,60,70])if(threshold<exit)a.push(genome({family:'rsi',hold,trend,period,threshold,exit}));
 for(const period of [10,20,40,60])for(const sd of [1.5,2,2.5])a.push(genome({family:'band',hold,trend,period,sd}));
 for(const fast of [5,10,20,40])for(const slow of [50,100,200])if(fast<slow)a.push(genome({family:'ma',hold,trend,fast,slow}));
 for(const lookback of [10,20,40,80])for(const exitLookback of [5,10,20])if(exitLookback<=lookback)a.push(genome({family:'channel',hold,trend,lookback,exitLookback}));
 }return a;}
const SPACE=space(),BY_ID=new Map(SPACE.map(g=>[id(g),g]));
function ema(f,n){let current=null;return f.map(b=>current=current===null?b.close:current+(b.close-current)*2/(n+1));}
function rsi(f,n){let gain=0,loss=0;return f.map((b,i)=>{if(!i)return null;const delta=b.close-f[i-1].close;
 if(i<=n){gain+=Math.max(delta,0);loss+=Math.max(-delta,0);if(i<n)return null;gain/=n;loss/=n;}
 else {gain=(gain*(n-1)+Math.max(delta,0))/n;loss=(loss*(n-1)+Math.max(-delta,0))/n;}
 return 100-100/(1+gain/Math.max(loss,1e-9));});}
function series(f,type,n){let c=cache.get(f);if(!c){c=new Map();cache.set(f,c);}const k=type+':'+n;if(!c.has(k))c.set(k,type==='ema'?ema(f,n):rsi(f,n));return c.get(k);}
function band(f,i,n,sd){if(i<n-1)throw Error('Missing band warmup');const r=f.slice(i-n+1,i+1);if(r.length!==n||r.some(b=>!b||!Number.isFinite(b.close)))throw Error('Missing band feature');const mean=r.reduce((a,b)=>a+b.close,0)/n;return {mean,lower:mean-sd*Math.sqrt(r.reduce((a,b)=>a+(b.close-mean)**2,0)/n)};}
function condition(f,i,g){g=genome(g);const a=f[i-1],b=f[i];if(!a||!b)throw Error('Missing closed entry');
 if(g.trend==='above200'&&!(b.close>series(f,'ema',200)[i]))return false;
 if(g.family==='rsi'){const s=series(f,'rsi',g.period);return Number.isFinite(s[i-1])&&s[i-1]<g.threshold&&s[i]>=g.threshold;}
 if(g.family==='band')return a.close<=band(f,i-1,g.period,g.sd).lower&&b.close>band(f,i,g.period,g.sd).lower;
 if(g.family==='ma'){const fast=series(f,'ema',g.fast),slow=series(f,'ema',g.slow);return fast[i-1]<=slow[i-1]&&fast[i]>slow[i];}
 const r=f.slice(i-g.lookback,i);if(r.length!==g.lookback)throw Error('Missing channel warmup');return b.close>Math.max(...r.map(x=>x.high));
}
function exitCondition(f,i,g){const b=f[i];if(!b)throw Error('Missing closed exit');
 if(g.family==='rsi')return series(f,'rsi',g.period)[i]>=g.exit;
 if(g.family==='band')return b.close>=band(f,i,g.period,g.sd).mean;
 if(g.family==='ma')return series(f,'ema',g.fast)[i]<=series(f,'ema',g.slow)[i];
 const r=f.slice(i-g.exitLookback,i);if(r.length!==g.exitLookback)throw Error('Missing channel exit');return b.close<Math.min(...r.map(x=>x.low));
}
function create(parent){const bases=parent.candidates(),template=bases.find(c=>c.id===MOMENTUM);if(!template)throw Error('Missing unchanged template');
 return {...parent,names:[...parent.names,...BY_ID.keys()],isStrategy:n=>BY_ID.has(n)||parent.isStrategy(n),
 candidates:()=>[...bases,...SPACE.map(g=>({...template,id:id(g),strategy:id(g),spec:g,params:{...template.params,maxHoldBars:g.hold}}))],
 entry(f,i,state,p){const g=BY_ID.get(p.strategyName);if(!g)return parent.entry(f,i,state,p);const blockers=[];
 if(i<600||!f[i]||!(f[i].atr14>0))blockers.push('warmupMissing');if(state.position||state.pendingEntry)blockers.push('alreadyInPosition');if(state.cooldown>0)blockers.push('cooldownBlocked');
 if(!blockers.length&&!condition(f,i,g))blockers.push('registeredSearchConditionFailed');return {passed:!blockers.length,side:'long',blockers};},
 exit(f,i,pos,p){const g=BY_ID.get(p.strategyName);if(!g)return parent.exit(f,i,pos,p);const held=i-pos.entryIndex;if(held>=g.hold)return {price:f[i].close,kind:'close-signal',reason:'BTC4h search registered time exit'};
 if(held<2)return null;return exitCondition(f,i,g)?{price:f[i].close,kind:'close-signal',reason:'BTC4h search '+g.family+' exit'}:null;}};
}
function forbidden(){const a=[{family:'channel',hold:48,trend:'none',lookback:20,exitLookback:20}];for(const threshold of [30,40])a.push({family:'rsi',hold:48,trend:'above200',period:14,threshold,exit:50});for(const period of [20,40])a.push({family:'band',hold:48,trend:'none',period,sd:2});a.push({family:'ma',hold:48,trend:'none',fast:20,slow:50});return new Set(a.map(key));}
function score(r){const b=r.views.find(x=>x.scenario==='base'),stress=r.views.filter(x=>['base','double-cost','delay-4h'].includes(x.scenario));if(!b||b.count<30||stress.some(x=>x.netPct===null))return -Infinity;
 return Math.min(...stress.map(x=>x.netPct))-.5*b.drawdownPct-.05*Math.max(0,100-b.count);}
function planBatch(observations,batchIndex,count=3){const used=new Set([...forbidden(),...observations.map(r=>key(r.genome))]),available=SPACE.filter(g=>!used.has(key(g)));const chosen=[];
 const add=(g,reason,parent=null)=>{if(chosen.length<count&&g&&!used.has(key(g))){chosen.push({id:id(g),genome:g,reason,parent});used.add(key(g));}};
 if(!observations.length){for(const g of [{family:'rsi',hold:24,trend:'none',period:14,threshold:40,exit:60},{family:'band',hold:24,trend:'none',period:20,sd:2},{family:'ma',hold:48,trend:'none',fast:10,slow:50}])add(genome(g),'registered-initial-family-anchor');}
 const parents=[...observations].filter(r=>Number.isFinite(score(r))).sort((a,b)=>score(b)-score(a)||key(a.genome).localeCompare(key(b.genome)));
 if(chosen.length<count&&parents.length){const p=parents[0],near=available.filter(g=>g.family===p.genome.family&&Object.keys(g).filter(k=>g[k]!==p.genome[k]).length===1).sort((a,b)=>key(a).localeCompare(key(b)));add(near[0],'single-parameter-neighbour-of-robust-development-parent',key(p.genome));}
 const families=['rsi','band','ma','channel'];for(let j=0;chosen.length<count&&j<families.length*2;j++){const family=families[(batchIndex+j)%families.length];const candidates=available.filter(g=>g.family===family&&!used.has(key(g))).sort((a,b)=>key(a).localeCompare(key(b)));add(candidates[0],'deterministic-family-exploration');}
 return chosen;
}
module.exports={BREAKOUT,MOMENTUM,SPACE,genome,key,id,ema,rsi,band,condition,exitCondition,create,forbidden,score,planBatch};
