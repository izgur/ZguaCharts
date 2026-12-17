'use strict';
const a=require('node:assert/strict'),R=require('../scripts/btc_4h_history_queue_rules_v1'),S=require('../scripts/btc_4h_research_pilot_statistics_v1');
function units(){
 a.equal(R.SPECS.length,6);a.equal(new Set(R.SPECS.map(s=>s.id)).size,6);
 const f=Array.from({length:605},(_,i)=>({time:i*14400,close:100,ema200:90,ema20:99,ema50:100,rsi14:20,atr14:1}));
 f[600]={...f[600],rsi14:45,ema20:102,ema50:101,ema200:100};
 a.equal(R.condition(f,600,R.SPECS[0]),false);f[600].ema200=90;a(R.condition(f,600,R.SPECS[0]));a(R.condition(f,600,R.SPECS[1]));a(R.condition(f,600,R.SPECS[4]));
 f[599].ema50=89;f[600].ema200=100;a(R.condition(f,600,R.SPECS[5]));
 for(const n of [20,40]){const g=f.map(x=>({...x,close:100}));g[599].close=80;g[600].close=99;a(R.condition(g,600,R.SPECS.find(s=>s.period===n)));const x=R.band(g,599,n);a(Math.abs(x.mean-(100-20/n))<1e-10);a(x.lower>80);a(Math.abs(x.lower-(x.mean-2*Math.sqrt(400*(n-1)/(n*n))))<1e-10);}
 const bases=[R.BREAKOUT,R.MOMENTUM].map(id=>({id,strategy:id,params:{minHoldBars:2,maxHoldBars:48,takeProfitAtr:5.5}}));
 const parent={names:bases.map(b=>b.id),candidates:()=>bases,isStrategy:n=>bases.some(b=>b.id===n),entry:()=>({passed:true}),exit:()=>({reason:'parent'})};
 const rules=R.create(parent);for(const s of R.SPECS){const p={...bases[0].params,strategyName:s.id};a.deepEqual(rules.candidates().find(c=>c.id===s.id).params,bases[0].params);
 a.equal(rules.entry(f,600,{position:{}},p).passed,false);a.equal(rules.entry(f,600,{pendingEntry:{}},p).passed,false);a.equal(rules.entry(f,600,{cooldown:1},p).passed,false);
 a.equal(rules.exit(f,600,{entryIndex:599},p),null);a.equal(rules.exit(f,600,{entryIndex:550},p).kind,'close-signal');
 a.equal(R.condition(f.slice(0,601),600,s),R.condition([...f.slice(0,601),{close:1e9}],600,s));}
 a.equal(rules.exit(f,600,{}, {strategyName:R.MOMENTUM}).reason,'parent');
 const g=f.map(b=>({...b,rsi14:60}));a.equal(rules.exit(g,600,{entryIndex:598},{...bases[0].params,strategyName:R.SPECS[0].id}).kind,'close-signal');
 a.throws(()=>R.band([{close:NaN}],0,1),/Missing/);a.throws(()=>R.condition(f,600,{family:'unknown'}),/Unregistered/);
 const interval=S.paired([],[]);a.equal(interval.alpha,.05/40);a.equal(interval.absolute.lowerPct,0);a.deepEqual(interval,S.paired([],[]));
 const {sessionDecision}=require('../scripts/btc_4h_history_queue_v1'),now=Date.parse('2026-12-04T12:00:00Z');
 a.equal(sessionDecision([],now),'step');a.equal(sessionDecision([{utcDay:'2026-12-04'}],now),'reuse');a.equal(sessionDecision(Array(6).fill({}),now),'finish');a.throws(()=>sessionDecision(Array(7).fill({}),now));
 return {passed:true,fixtureOnly:true,checks:['six unique fixed specifications','RSI/MA crossing equality','population-SD band arithmetic','entry blockers','identical risk/protective params','minimum/time exit','parent control unchanged','closed exit','prefix causality','missing feature refusal','fixed family alpha','deterministic bounds','daily reuse','six-session cap']};
}
module.exports={units};if(require.main===module)console.log(JSON.stringify(units()));
