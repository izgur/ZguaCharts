'use strict';
const a=require('node:assert/strict'),R=require('../scripts/btc_4h_research_loop_rules_v1');
function units(){const {capacity,workerAllowed}=require('../scripts/btc_4h_research_loop_v1');
 const all=R.SPACE;a.equal(new Set(all.map(R.key)).size,all.length);a.equal(new Set(all.map(R.id)).size,all.length);a(all.length>100);a(all.every(g=>R.id(g).startsWith('Btc4hSearch')));
 a.throws(()=>R.genome({...all[0],hold:0}),/Invalid/);a.throws(()=>R.genome({...all[0],unknown:1}),/Invalid/);a.throws(()=>R.genome({family:'unsupported',hold:48,trend:'none'}),/Unregistered/);
 const first=R.planBatch([],0);a.equal(first.length,3);a.equal(R.planBatch([],0,1).length,1);a.equal(R.planBatch([],0,0).length,0);a.equal(new Set(first.map(c=>c.genome.family)).size,3);a.deepEqual(first,R.planBatch([],0));a(first.every(c=>!R.forbidden().has(R.key(c.genome))));
 const sample=g=>({genome:g,views:[{scenario:'base',count:150,netPct:8,drawdownPct:3},{scenario:'double-cost',count:150,netPct:6,drawdownPct:3},{scenario:'delay-4h',count:150,netPct:5,drawdownPct:3}]});
 const observations=[sample(first[0].genome)],next=R.planBatch(observations,1);a.equal(next.length,3);a.equal(next[0].genome.family,first[0].genome.family);a.equal(Object.keys(next[0].genome).filter(k=>next[0].genome[k]!==first[0].genome[k]).length,1);a.equal(next[0].parent,R.key(first[0].genome));
 const seen=new Set();let obs=[];for(let i=0;i<8;i++){const batch=R.planBatch(obs,i);a.equal(batch.length,3);for(const c of batch){a(!seen.has(R.key(c.genome)));seen.add(R.key(c.genome));obs.push(sample(c.genome));}}a.equal(seen.size,24,'search must continue beyond six candidates');
 a.equal(capacity(64,0),0);a.equal(capacity(60,0),1);a.equal(capacity(13,8),3);a.equal(capacity(56,8),0);
 const policy={controls:[R.MOMENTUM,R.BREAKOUT]},batch={candidates:first};for(const id of [...policy.controls,...first.map(c=>c.id)])a(workerAllowed(id,policy,batch));a(!workerAllowed('unknown',policy,batch));
 const f=Array.from({length:660},(_,i)=>{const close=100+Math.sin(i*.3)*5+i*.01;return {time:i*14400,open:close-.1,close,high:close+1,low:close-1,atr14:1};});
 const native=require('../reports/research-campaigns/btc-plan1-4h-v1/engine/core/indicators');const rr=native.rsi(f.map(b=>b.close),14),er=native.ema(f.map(b=>b.close),20);const r=R.rsi(f,14),e=R.ema(f,20);const seed=R.rsi([{close:100},{close:101},{close:100},{close:102}],2);a(Math.abs(seed[2]-50)<1e-10);a(Math.abs(seed[3]-83.33333333333333)<1e-10);for(let i=600;i<f.length;i++)a(Math.abs(rr[i]-r[i])<1e-8);for(let i=0;i<f.length;i++)a(Math.abs(er[i]-e[i])<1e-9);
 for(const c of first.concat(R.planBatch([],3))){a.equal(R.condition(f.slice(0,601),600,c.genome),R.condition(f,600,c.genome));a.equal(R.exitCondition(f.slice(0,601),600,c.genome),R.exitCondition(f,600,c.genome));}
 const constants=Array.from({length:40},()=>({close:100}));a.equal(R.band(constants,39,20,2).lower,100);a.throws(()=>R.band([{close:NaN}],0,1,2),/Missing/);
 const bases=policy.controls.map(id=>({id,strategy:id,params:{takeProfitAtr:5.5,minHoldBars:2,maxHoldBars:48}})),parent={names:policy.controls,candidates:()=>bases,isStrategy:n=>policy.controls.includes(n),entry:()=>({passed:true}),exit:()=>({reason:'parent'})},rules=R.create(parent);
 for(const c of first){const p={strategyName:c.id};a.equal(rules.entry(f,600,{position:{}},p).passed,false);a.equal(rules.entry(f,600,{pendingEntry:{}},p).passed,false);a.equal(rules.entry(f,600,{cooldown:1},p).passed,false);a.equal(rules.exit(f,600,{entryIndex:599},p),null);a.equal(rules.exit(f,600,{entryIndex:500},p).kind,'close-signal');a.equal(rules.candidates().find(x=>x.id===c.id).params.takeProfitAtr,5.5);}
 a.equal(rules.exit(f,600,{}, {strategyName:R.BREAKOUT}).reason,'parent');
 const inherited=require('./btc_plan1_v1').units();a(inherited.passed);
 return {passed:true,fixtureOnly:true,grammarSize:all.length,checks:['unique causal genomes','schema/missing-feature refusal','deterministic feedback planning','one-parameter refinement','no exact duplicates','continues after six candidates','daily budget boundary','both reference controls admitted','independent Wilder RSI seed and post-warmup/native EMA parity','prefix causality','entry/risk guards','min/time exits','inherited data firewall/receipts/orphans/locks/accounting'],inherited};
}
module.exports={units};if(require.main===module)console.log(JSON.stringify(units()));
