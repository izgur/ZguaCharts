const assert=require('assert'),s=require('../scripts/btc_opportunity_panels');
const panels=s.panels();assert.equal(panels.length,7);assert.equal(panels.filter(p=>p.role==='discovery').length,4);for(let i=1;i<panels.length;i++)assert.equal(panels[i-1].to,panels[i].from);assert(panels.at(-1).to<1759708800);
assert.equal(s.models().length,54);assert(s.models().every(m=>m.tactic.includes(m.timeframe)));
const bars=Array.from({length:620},(_,i)=>({time:i*900,open:100+i*.1,high:101+i*.1,low:99+i*.1,close:100+i*.1,volume:100})),frame=s.enrich(bars),model={family:'momentum',regime:'bullish'};
assert(s.entry(frame,600,model,8,.1));assert(!s.entry(frame,600,{...model,family:'reversal'},8,.1));assert(!s.entry(frame,599,model,8,.1));
const before=frame[600];bars[601].close=1e9;assert.deepEqual(before,s.enrich(bars)[600]);assert.deepEqual(before,s.enrich(bars.slice(0,601))[600]);
const plan={alpha:.05/54,bootstrapReplicates:100,models:[{id:'15m-momentum-bullish-48',timeframe:'15m'}]};
const cells=Array.from({length:4},(_,i)=>({id:plan.models[0].id,metrics:{meanNetBps:10},rows:Array.from({length:30},(_,j)=>({week:i*30+j,doubleCostNetBps:5,excessBps:2}))}));
assert(s.discoveryGate(cells,plan).passed);assert.equal(s.select(cells,plan).length,1);
assert(!s.discoveryGate(cells.map(c=>({...c,rows:c.rows.slice(0,2)})),plan).passed);
assert(!s.discoveryGate(cells.map(c=>({...c,metrics:{meanNetBps:-1}})),plan).passed);
const parent=require('../reports/research-campaigns/btc-entry-comparison-v4/plan.json'),start=1696118400;
const execution=Array.from({length:700*3},(_,i)=>{const close=100+i*.01;return {time:start+i*300,open:close-.005,high:close+.03,low:close-.03,close,volume:100};});
const trial=s.exitTest({id:'15m-test',tactic:'Btc15mTestV1',timeframe:'15m',seconds:900,family:'momentum',regime:'bullish',horizon:4},{id:'fixture',from:start+600*900,to:start+700*900},{id:'base',cost:1,delay:0},{id:'baseline',params:{}},parent,execution);
assert(trial.tradeList.length>0);assert.equal(trial.metrics.trades,trial.tradeList.length);assert(trial.tradeList.every(t=>t.entryFillTime>=t.entrySignalTime+900));
for(const policy of [{id:'baseline',params:{}},{id:'target-2R',params:{takeProfitAtr:6,trailingActivationR:100000,breakEvenAtR:100000}},{id:'partial50-trail',params:{researchExitMode:'staged',captureTargets:[1],captureFraction:.5,captureTrailMultiplier:1.5}}])for(const stress of parent.stresses){
 const r=s.exitTest({id:'15m-test',tactic:'Btc15mTestV1',timeframe:'15m',seconds:900,family:'momentum',regime:'bullish',horizon:4},{id:'fixture',from:start+600*900,to:start+700*900},stress,policy,parent,execution);
 assert(r.tradeList.length>0);assert(Number.isFinite(r.metrics.net));assert(r.tradeList.every(t=>t.entryFillTime>=t.entrySignalTime+(1+stress.delay)*900));
}
console.log('Opportunity panels: nonreserved chronology, causal prefix stability, model scope and discovery-only selection passed');
