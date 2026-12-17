const assert=require('node:assert/strict'),J=require('../static/btc-context-journal.js');
const data={version:1,displayOnly:true,selectedTime:100,hiddenPanels:[],snapshot:{symbol:'BTCUSDT',source:'Bybit',displayOnly:true,frame:'1h',asOf:900,warnings:['Coverage gap'],events:[],positioning:[],panels:['price','oi','oi-change','pressure','liquidations','cvd','vwap','funding','basis'].map(id=>({id,name:id,unit:'%',interval:'1h',series:[{name:id,data:[{time:100,value:0,partial:true}]}]}))}};
assert.equal(J.validate(data),data);
for(const mutate of [d=>d.snapshot.symbol='ETHUSDT',d=>d.snapshot.frame='1m',d=>d.snapshot.panels[0].series[0].data.push({time:100,value:1}),d=>d.snapshot.panels[0].series[0].data[0].value=null,d=>d.snapshot.events.push({kind:null}),d=>d.hiddenPanels.push('unknown')]){const copy=structuredClone(data);mutate(copy);assert.throws(()=>J.validate(copy));}
const entries=[{note:'OI rising <b>test</b>',frame:'1h',asOf:1794913200,savedAt:1794913200000},{note:'Funding quiet',frame:'4h',asOf:1794913200,savedAt:1794913200000}];
assert.equal(J.search(entries,'oi 1h').length,1);assert.equal(J.search(entries,'FUNDING').length,1);assert.equal(J.search(entries,'2026-11-17').length,2);assert.equal(J.search(entries,'absent').length,0);
assert.equal(J.bytes('abc'),3);assert.equal(J.bytes('\u20ac'),3);
console.log('BTC journal: BTC scope, schema, duplicate timestamps, missing values, search and UTF-8 limits passed');
