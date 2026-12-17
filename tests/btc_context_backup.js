const assert=require('node:assert/strict'),J=require('../static/btc-context-journal.js');
const captured={version:1,displayOnly:true,selectedTime:100,hiddenPanels:[],snapshot:{symbol:'BTCUSDT',source:'Bybit',displayOnly:true,frame:'1h',asOf:900,warnings:[],events:[],positioning:[],panels:['price','oi','oi-change','pressure','liquidations','cvd','vwap','funding','basis'].map(id=>({id,name:id,interval:'1h',unit:'USDT',series:[{name:id,data:[{time:100,value:0}]}]}))}};
const raw=JSON.stringify(captured),entry={id:'00000000-0000-4000-8000-000000000001',savedAt:1000,updatedAt:1000,note:'Original',frame:'1h',asOf:900,selectedTime:100,bytes:J.bytes(raw),snapshotJson:raw,sha256:'a'.repeat(64)};
assert.deepEqual(J.recordShape(entry),entry);
assert.throws(()=>J.recordShape({...entry,id:'__proto__'}));assert.throws(()=>J.recordShape({...entry,bytes:1}));assert.throws(()=>J.recordShape({...entry,savedAt:Infinity}));
const next={...entry,id:'00000000-0000-4000-8000-000000000002',note:'New note'};
let plan=J.classifyImport([entry,next],[entry]);assert.equal(plan.duplicates,1);assert.equal(plan.additions.length,1);assert.equal(plan.countAfter,2);
assert.equal(J.classifyImport([{...entry,note:'Different'}],[entry]).conflicts,1);
assert.equal(J.classifyImport([{...entry,id:next.id}],[entry]).duplicates,1);
assert.equal(J.classifyImport([entry,next],[],{maxCount:1}).fits,false);
assert.equal(J.classifyImport([entry],[],{maxTotal:1}).fits,false);
assert.equal(J.classifyImport([entry,entry],[]).additions.length,1);
for(const mutate of [d=>d.selectedTime=1e20,d=>d.snapshot.panels[0].updated={},d=>d.snapshot.panels[0].series[0].data[0].time=901,d=>d.snapshot.panels[0].series[0].data[0].time=-300000,d=>d.snapshot.panels[0].series=[],d=>d.snapshot.panels[0].reportedEvents={},d=>d.snapshot.panels[0].series[0].data[0].value=1e200,d=>d.snapshot.panels[0].series[0].data=Array.from({length:300},(_,time)=>({time,value:1,breakBefore:true}))]){
 const d=structuredClone(captured);mutate(d);assert.throws(()=>J.validate(d));
}
const hostile=structuredClone(captured);hostile.snapshot.extra=JSON.parse('{"__proto__":{"polluted":true}}');assert.throws(()=>J.validate(hostile));assert.equal({}.polluted,undefined);
assert.throws(()=>J.parseJson('['.repeat(64)+'0'+']'.repeat(64)));
assert.deepEqual(J.parseJson(JSON.stringify({note:'[ "quoted" \\ escaped ]'})),{note:'[ "quoted" \\ escaped ]'});
assert.equal(JSON.stringify(entry.snapshotJson),JSON.stringify(raw));
console.log('BTC backup: metadata, duplicate/conflict classification, count/byte limits, timestamp/span guards and unsafe-property rejection passed');
