'use strict';
const assert=require('node:assert/strict');
const {summarize,pressure}=require('../scripts/report_btc_operational_audit');
const start=Date.parse('2026-11-16T12:00:00Z'), manifest={startedAt:new Date(start).toISOString(),endsAt:new Date(start+86400000).toISOString()};
function row(seconds,options={}) {
  return {at:new Date(start+seconds*1000).toISOString(),symbol:'BTCUSDT',localOnly:true,sampleDurationSeconds:0.2,
    host:{cpuPercent:10,memoryAvailableBytes:100,memoryTotalBytes:1000,diskQueue:0},workers:{spot:{identity:{verified:true}}},
    feeds:{spot:{pid:10,at:new Date(start+seconds*1000).toISOString(),connected:true,reconnects:0}},...options};
}
assert.equal(pressure(row(0)),false);assert.equal(pressure({host:null}),null);
const a=row(0),b=row(60),c=row(120);
b.receipt={minute:start,availableAt:start+75000,recordHash:'a'.repeat(64)};
// A receipt claiming future availability at the observation time is not counted.
assert.equal(summarize([a,b],manifest).receiptObservations,0);
c.receipt=b.receipt;
let result=summarize([a,b,c,row(180,{receipt:b.receipt})],manifest);
assert.equal(result.receiptObservations,1);assert.equal(result.receiptDelayMedianSeconds,15);
assert.equal(result.resourcePressureSamples,0);assert.match(result.conclusion,/Inconclusive/);
const stalled=row(300);stalled.host.cpuPercent=98;stalled.feeds.spot.reconnects=2;
stalled.feeds.spot.at=new Date(start).toISOString();
stalled.receipt={minute:start+120000,availableAt:start+230000,recordHash:'b'.repeat(64)};
result=summarize([a,stalled],manifest);
assert.equal(result.missingObservationIntervals.length,1);
assert.equal(result.warningEventsAlongsidePressure,2);
assert.equal(result.lateReceiptObservations,1);
assert.match(result.conclusion,/cause unproven/);
// New worker counters must not be interpreted as reconnect deltas.
const replaced=row(360);replaced.feeds.spot.pid=11;replaced.feeds.spot.reconnects=99;
result=summarize([stalled,replaced],manifest);
assert.equal(result.healthAndReconnectEvents.filter(e=>e.type==='reconnect-counter-increase').length,0);
assert.equal(result.healthAndReconnectEvents.filter(e=>e.type==='worker-transition').length,1);
assert.equal(summarize([row(0,{host:null})],manifest).hostCounterSamples,0);
assert.throws(()=>summarize([c,b],manifest),/order/);
assert.throws(()=>summarize([row(86400)],manifest),/scope/);
assert.throws(()=>summarize([row(0,{symbol:'ETHUSDT'})],manifest),/scope/);
assert.throws(()=>summarize([a],{...manifest,endsAt:'2027-01-01T00:00:00Z'}),/interval/);
console.log('Operational audit: delayed publication, stalls, missing counters, worker transitions and scope fixtures passed');

// Exercise the full report writer against an isolated in-memory filesystem.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const code=fs.readFileSync(path.join(__dirname,'../scripts/report_btc_operational_audit.js'));
const sampler=fs.readFileSync(path.join(__dirname,'../scripts/watch-btc-operational-audit.ps1'));
const root=path.resolve(__dirname,'..'), session='20261116T120000Z',dir=path.join(root,'reports/research-campaigns/btc-operational-audit-v1',session);
const files=new Map([
  [path.join(dir,'manifest.json'),Buffer.from(JSON.stringify({...manifest,symbol:'BTCUSDT',paperOnly:true,localOnly:true,sources:{sampler:digest(sampler),reporter:digest(code)}}))],
  [path.join(dir,'samples.jsonl'),Buffer.from([a,b,c].map(x=>JSON.stringify(x)).join('\n')+'\n')],
  [path.join(root,'scripts/watch-btc-operational-audit.ps1'),sampler],
  [path.join(root,'scripts/report_btc_operational_audit.js'),code]
]);
const fakeFs={
  readFileSync(file,encoding){assert(files.has(file),'Unexpected read '+file);return encoding?files.get(file).toString(encoding):files.get(file);},
  existsSync:file=>files.has(file),statSync:file=>({size:files.get(file).length}),
  writeFileSync(file,value,options){assert.equal(options.flag,'wx');assert(!files.has(file));files.set(file,Buffer.from(value));}
};
class Clock extends Date {static now(){return start+86400000;}}
const context={require:name=>name==='node:fs'?fakeFs:require(name),module:{exports:{}},__dirname:path.join(root,'scripts'),Date:Clock,console:{log(){}}};
vm.createContext(context);vm.runInContext(code.toString(),context);
vm.runInContext(`run('${session}')`,context);
const resultBefore=Buffer.from(files.get(path.join(dir,'report.json')));
vm.runInContext(`run('${session}')`,context);
assert.deepEqual(files.get(path.join(dir,'report.json')),resultBefore);
const receiptFile=path.join(dir,'report.receipt.json'),receiptBefore=files.get(receiptFile);
files.delete(receiptFile);
assert.throws(()=>vm.runInContext(`run('${session}')`,context),/incomplete/);
files.set(receiptFile,receiptBefore);
const inputFile=path.join(dir,'samples.jsonl');files.set(inputFile,Buffer.from(JSON.stringify(a)+'\n'));
assert.throws(()=>vm.runInContext(`run('${session}')`,context),/different/);
files.set(path.join(root,'scripts/watch-btc-operational-audit.ps1'),Buffer.from('changed'));
assert.throws(()=>vm.runInContext(`run('${session}')`,context),/Source receipt mismatch/);
assert.deepEqual(files.get(path.join(dir,'report.json')),resultBefore);
console.log('Operational audit: isolated final receipts, completed-result reuse, partial writes and tamper refusal passed');
