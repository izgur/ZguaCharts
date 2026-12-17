const assert=require('node:assert/strict'),I=require('../static/btc-context-inspection.js');
const snapshot={asOf:900,frame:'1h',warnings:['Gap'],panels:[
 {id:'price',name:'Price',interval:'1h',unit:'USDT',updated:890,stale:false,series:[{name:'Close',data:[{time:100,value:0},{time:200,value:30}]}]},
 {id:'pressure',name:'Pressure',interval:'15m',unit:'%',updated:800,stale:true,series:[{name:'Spot',data:[{time:101,value:9}]},{name:'Perp',data:[{time:100,value:-5,partial:true,breakBefore:true}]}]}
]};
const original=JSON.stringify(snapshot);
assert.deepEqual(I.times(snapshot),[100,101,200]);
const rows=I.inspect(snapshot,100);
assert.equal(rows[0].value,0,'Recorded zero must remain zero');
assert.equal(rows[1].value,null,'Adjacent timestamp must not be substituted');
assert.equal(rows[1].sourceStale,true);assert.equal(rows[2].partial,true);assert.equal(rows[2].segmentStart,true);
assert(I.inspect(snapshot,150).every(r=>r.value===null));
assert.deepEqual(I.inspect(snapshot,null),[]);
const exported=I.exported(snapshot,100,true,new Set(['pressure']),900000);
assert.equal(exported.snapshot,snapshot);assert.equal(exported.selectedTime,100);assert.equal(exported.pinned,true);assert.deepEqual(exported.hiddenPanels,['pressure']);
assert.deepEqual(JSON.parse(JSON.stringify(exported)).snapshot,snapshot);
assert.equal(JSON.stringify(snapshot),original,'Inspection must not mutate source observations');
console.log('BTC inspection: exact timestamps, missing/zero/partial/stale/reset states, immutable export passed');
