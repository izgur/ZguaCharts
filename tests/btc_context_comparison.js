const assert=require('node:assert/strict'),C=require('../static/btc-context-comparison.js');
function entry(id,time,value){return {id,note:'Note '+id,sha256:id,data:{selectedTime:time,snapshot:{frame:'1h',asOf:time+100,warnings:['Gap'],panels:[{id:'price',name:'Price',unit:'USDT',interval:'1h',stale:false,series:[{name:'Close',data:[{time,value}]}]}]}}};}
const a=entry('a',100,0),b=entry('b',200,5),original=JSON.stringify([a,b]);
let result=C.compare(a,b);assert.equal(result.rows[0].delta,5);assert.equal(result.elapsedSeconds,100);assert.equal(C.compare(b,a).rows[0].delta,-5);assert.equal(JSON.stringify([a,b]),original);
assert.throws(()=>C.compare(a,a));
function reason(edit){const right=structuredClone(b);edit(right);return C.compare(a,right).rows[0];}
assert.equal(reason(x=>x.data.snapshot.frame='4h').delta,null);
assert.equal(reason(x=>x.data.snapshot.panels[0].unit='BTC').reason,'Different units');
assert.equal(reason(x=>x.data.snapshot.panels[0].stale=true).reason,'Stale source at capture');
assert.equal(reason(x=>x.data.snapshot.panels[0].series[0].data[0].partial=true).reason,'Partial interval');
assert.equal(reason(x=>x.data.snapshot.panels[0].series[0].data[0].time=201).reason,'Exact observation unavailable');
assert.equal(reason(x=>x.data.selectedTime=null).reason,'Exact observation unavailable');
assert.equal(reason(x=>x.data.snapshot.panels[0].series.push(structuredClone(x.data.snapshot.panels[0].series[0]))).reason,'Ambiguous series names');
const percentA=entry('a',100,30),percentB=entry('b',200,35);for(const x of [percentA,percentB])x.data.snapshot.panels[0].unit='%';assert.equal(C.compare(percentA,percentB).rows[0].delta,5);assert.equal(C.compare(percentA,percentB).rows[0].deltaUnit,'percentage points');
const ca=entry('a',100,10),cb=entry('b',200,20);
for(const e of [ca,cb]){e.data.snapshot.panels[0].id='cvd';e.data.snapshot.panels[0].series[0].data.unshift({time:0,value:0,breakBefore:true});}
assert.equal(C.compare(ca,cb).rows[0].delta,10);cb.data.snapshot.panels[0].series[0].data.at(-1).breakBefore=true;assert.equal(C.compare(ca,cb).rows[0].delta,null);
for(const e of [ca,cb]){e.data.snapshot.panels[0].id='vwap';e.data.snapshot.panels[0].series[0].name='Anchored VWAP';e.data.snapshot.anchor=60;}
assert.equal(C.compare(ca,cb).rows[0].delta,10);cb.data.snapshot.anchor=120;assert.equal(C.compare(ca,cb).rows[0].delta,null);
for(const e of [ca,cb])e.data.snapshot.panels[0].series[0].name='UTC session VWAP';assert.equal(C.compare(ca,cb).rows[0].delta,10);cb.data.selectedTime=86400;cb.data.snapshot.panels[0].series[0].data=[{time:86400,value:20}];assert.equal(C.compare(ca,cb).rows[0].delta,null);
const hugeA=entry('a',100,-1e308),hugeB=entry('b',200,1e308);assert.equal(C.compare(hugeA,hugeB).rows[0].reason,'Difference is not finite');
console.log('BTC comparison: exact timestamps, zero/missing, intervals/units, stale/partial, CVD/VWAP baselines, signed deltas and immutable inputs passed');
