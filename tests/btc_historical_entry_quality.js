const assert=require('assert'),{runExits,qualityCell}=require('../scripts/btc_historical_entry_quality');
const parent={jobs:[{id:'15m-test',timeframe:'15m',candidate:{params:{initialStopAtrMultiplier:3}}}],blocks:[{name:'first'},{name:'later'}],stresses:[{id:'base'},{id:'double'},{id:'delay'}]};
const plan={primaryHorizon:4,exits:[{id:'time-capped-baseline',params:{}},{id:'two-R-target',params:{trailingActivationR:100000}},{id:'trail-1.5ATR',params:{researchExitMode:'adaptive',captureTrailMultiplier:1.5}}]};
let calls=0,saves=0;assert.deepEqual(runExits([],parent,[],plan,()=>{throw Error('Must not run exits without entry edge');}),[]);
const rows=runExits(['15m-test'],parent,[],plan,(job,block,stress)=>{calls++;assert.equal(job.candidate.params.maxHoldBars,4);if(job.candidate.params.trailingActivationR)assert.equal(job.candidate.params.takeProfitAtr,6);return {metrics:{net:1},screenFailures:[]};},()=>saves++);
assert.equal(calls,18);assert.equal(saves,18);assert.equal(rows.length,18);assert.equal(parent.jobs[0].candidate.params.maxHoldBars,undefined);
console.log('Historical entry-quality exit gate: no-edge skip, all 18 fixed comparisons, unchanged source parameters passed');
