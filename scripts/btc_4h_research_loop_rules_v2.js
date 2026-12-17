'use strict';
const crypto=require('node:crypto'),cache=new WeakMap();
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const BREAKOUT='Btc4hPlan1BreakoutControlV1',MOMENTUM='Btc4hPlan1Momentum28dV1';
const SPACE=[];for(const family of ['breakout','pullback','range'])for(const setting of [0,1])for(const exit of ['bracket','channel','managed'])SPACE.push(Object.freeze({family,setting,exit}));
function genome(g){const x=SPACE.find(x=>hash(x)===hash(g));if(!x)throw Error('Unregistered 4h genome');return x;}
const key=g=>hash(genome(g)),id=g=>'Btc4hMechanism'+g.family[0].toUpperCase()+g.family.slice(1)+'V2_'+key(g).slice(0,16),BY_ID=new Map(SPACE.map(g=>[id(g),g]));
function features(f){let s=cache.get(f);if(s)return s;const ema=n=>{let v=null;return f.map(b=>v=v===null?b.close:v+(b.close-v)*2/(n+1));};
 let gain=0,loss=0;const rsi=f.map((b,i)=>{if(!i)return null;const d=b.close-f[i-1].close;if(i<=14){gain+=Math.max(d,0);loss+=Math.max(-d,0);if(i<14)return null;gain/=14;loss/=14;}else{gain=(gain*13+Math.max(d,0))/14;loss=(loss*13+Math.max(-d,0))/14;}return gain===0&&loss===0?50:loss===0?100:100-100/(1+gain/loss);});
 const mean=[],sd=[];for(let i=0;i<f.length;i++){if(i<19){mean.push(null);sd.push(null);continue;}const a=f.slice(i-19,i+1).map(b=>b.close),m=a.reduce((n,x)=>n+x,0)/20;mean.push(m);sd.push(Math.sqrt(a.reduce((n,x)=>n+(x-m)**2,0)/20));}
 s={ema20:ema(20),ema200:ema(200),rsi,mean,sd};cache.set(f,s);return s;
}
function condition(f,i,g){g=genome(g);if(i<600)return false;const s=features(f),b=f[i],a=f[i-1];if(!a||!b)throw Error('Missing closed signal');
 if(g.family==='breakout'){const n=[20,55][g.setting];return b.close>s.ema200[i]&&b.close>Math.max(...f.slice(i-n,i).map(b=>b.high));}
 if(g.family==='pullback'){const threshold=[35,45][g.setting];return b.close>s.ema200[i]&&s.ema200[i]>s.ema200[i-6]&&s.rsi[i-1]<threshold&&s.rsi[i]>=threshold;}
 const n=[1.5,2][g.setting];return Math.abs(s.ema20[i]/s.ema200[i]-1)<=.02&&a.close<=s.mean[i-1]-n*s.sd[i-1]&&b.close>s.mean[i]-n*s.sd[i];
}
function parameters(g){genome(g);const common={minHoldBars:2,cooldownBars:0};
 if(g.exit==='bracket')return {...common,initialStopAtrMultiplier:2,atrMultiplier:2,takeProfitAtr:4,trailingActivationR:1e6,trailingAtrMultiplier:1e6,breakEvenAtR:0,maxHoldBars:24};
 if(g.exit==='channel')return {...common,initialStopAtrMultiplier:3,atrMultiplier:3,takeProfitAtr:1e6,trailingActivationR:1e6,trailingAtrMultiplier:1e6,breakEvenAtR:0,maxHoldBars:120};
 return {...common,initialStopAtrMultiplier:2.2,atrMultiplier:2.2,takeProfitAtr:5.5,trailingActivationR:1.5,trailingAtrMultiplier:2.8,breakEvenAtR:1.5,maxHoldBars:48};
}
function create(parent){const bases=parent.candidates(),template=bases.find(c=>c.id===MOMENTUM);if(!template)throw Error('Missing control template');return {...parent,names:[...parent.names,...BY_ID.keys()],isStrategy:n=>BY_ID.has(n)||parent.isStrategy(n),candidates:()=>[...bases,...SPACE.map(g=>({...template,id:id(g),strategy:id(g),spec:g,params:{...template.params,...parameters(g)}}))],
 entry(f,i,state,p){const g=BY_ID.get(p.strategyName);if(!g)return parent.entry(f,i,state,p);const blockers=[];if(i<600||!(f[i]?.atr14>0))blockers.push('warmupMissing');if(state.position||state.pendingEntry)blockers.push('alreadyInPosition');if(state.cooldown>0)blockers.push('cooldownBlocked');if(!blockers.length&&!condition(f,i,g))blockers.push('registeredMechanismFailed');return {passed:!blockers.length,side:'long',blockers};},
 exit(f,i,pos,p){const g=BY_ID.get(p.strategyName);if(!g)return parent.exit(f,i,pos,p);const b=f[i],held=i-pos.entryIndex;if(held>=parameters(g).maxHoldBars)return {price:b.close,kind:'close-signal',reason:'BTC4h V2 fixed time exit'};if(held<2||g.exit==='bracket')return null;
 const s=features(f),passed=g.exit==='channel'?b.close<Math.min(...f.slice(i-10,i).map(b=>b.low)):g.family==='range'?b.close>=s.mean[i]:g.family==='pullback'?s.rsi[i]>=60:b.close<Math.min(...f.slice(i-10,i).map(b=>b.low));return passed?{price:b.close,kind:'close-signal',reason:'BTC4h V2 '+g.exit+' '+g.family+' exit'}:null;}};
}
function feasibility(f,from,to){return SPACE.map(g=>{let count=0;for(let i=600;i<f.length-2;i++)if(f[i].time>=from&&f[i].time<to&&condition(f,i,g))count++;return {id:id(g),genome:g,rawEntryOpportunities:count,minimumCompletedTrades:100,eligible:count>=100,note:'Necessary upper-bound check only. Ignores occupancy, cooldown and exit timing; cannot establish attainable trade count or profits.'};});}
function planBatch(obs,batchIndex,count=3){const used=new Set(obs.map(x=>key(x.genome)));return SPACE.filter(g=>!used.has(key(g))).slice(0,count).map(g=>({id:id(g),genome:g,reason:'predeclared-mechanism-and-exit-sequence',parent:null}));}
module.exports={BREAKOUT,MOMENTUM,SPACE,genome,key,id,features,condition,parameters,create,feasibility,planBatch,forbidden:()=>new Set()};
