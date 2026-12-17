const assert=require('assert'),crypto=require('crypto'),{validateHistory}=require('../scripts/run_spot_flow_checkpoint');
const date='2026-10-31',asOf=Date.parse(date+'T12:00:00Z'),input={asOfMs:asOf,rows:[]},hash=crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
const files={[date+'.json']:{symbol:'BTCUSDT',paperOnly:true,strategyExperimentStarted:false,reservedHoldoutConsumed:false,inputHash:hash,data:{asOfMs:asOf},publication:{counts:{acceptedMinutes:10}}},[date+'-input.json']:input,[date+'-input.receipt.json']:{hash},[date+'.started.json']:{}};
assert.equal(validateHistory(Object.keys(files),n=>files[n],asOf+1),1);
assert.throws(()=>validateHistory([date+'.started.json'],n=>files[n],asOf+1),/Interrupted/);
assert.throws(()=>validateHistory(Object.keys(files),n=>n.endsWith('-input.json')?{...input,extra:true}:files[n],asOf+1),/receipt/);
assert.throws(()=>validateHistory(Object.keys(files),n=>files[n],asOf-1),/time/);
files[date+'.json'].strategyExperimentStarted=true;assert.throws(()=>validateHistory(Object.keys(files),n=>files[n],asOf+1),/scope/);
console.log('Flow checkpoint guard: immutable receipts, orphan attempts, scope and future time rejection passed');
