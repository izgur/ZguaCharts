const assert=require('node:assert/strict'),{review}=require('../scripts/review_btc_operational_audit');
const start=Date.parse('2026-11-16T22:15:00Z'),at=s=>new Date(start+s*1000).toISOString(),manifest={startedAt:at(0),endsAt:at(86400)};
function row(seconds,feed,duration=20){return {at:at(seconds),symbol:'BTCUSDT',localOnly:true,sampleDurationSeconds:duration,feeds:{spot:feed},workers:{},host:null};}
const healthy={at:at(15),lastMessageAt:at(15),connected:true,pid:1};
let r=review([row(0,healthy)],manifest);
assert.equal(r.originalSummary.healthAndReconnectEvents.length,1);assert.equal(r.timingArtefacts.length,1);assert.equal(r.pollEndHealthWarnings.length,0);assert(r.partial);
r=review([row(0,{...healthy,at:at(30)})],manifest);assert.equal(r.pollEndHealthWarnings.length,1);assert.equal(r.timingArtefacts.length,0);
r=review([row(0,{error:'incomplete JSON'})],manifest);assert.equal(r.observerReadFailures.length,1);assert.equal(r.pollEndHealthWarnings.length,0);
r=review([row(200,{at:at(0),lastMessageAt:at(0),connected:false})],manifest);assert.equal(r.pollEndHealthWarnings.length,1);
r=review([row(0,healthy),row(86380,{at:at(86380),connected:true})],manifest);assert.equal(r.partial,true);
r=review([row(0,healthy),row(86380,{at:at(86380),connected:true})],manifest,true);assert.equal(r.partial,false);
r=review([row(0,healthy),row(60,{missing:true}),row(120,{...healthy,at:at(120)}),row(180,{...healthy,at:at(180),pid:2})],manifest);
assert.equal(r.workerTransitions.length,1);assert.equal(r.workerTransitions[0].toPid,2);
console.log('Operational review: polling-window artefacts, genuine future/stale/disconnected status, missing evidence and partial labeling passed');

// Full writer/receipt lifecycle stays inside an in-memory filesystem.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),scriptDir=path.join(root,'scripts'),session='20261116T221500Z';
const sourceDir=path.join(root,'reports/research-campaigns/btc-operational-audit-v1',session),files=new Map(),directories=new Set(),logs=[];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
for(const f of ['watch-btc-operational-audit.ps1','report_btc_operational_audit.js','review_btc_operational_audit.js'])files.set(path.join(scriptDir,f),fs.readFileSync(path.join(scriptDir,f)));
const manifestBytes=Buffer.from(JSON.stringify({...manifest,symbol:'BTCUSDT',paperOnly:true,localOnly:true,sources:{sampler:sha(files.get(path.join(scriptDir,'watch-btc-operational-audit.ps1'))),reporter:sha(files.get(path.join(scriptDir,'report_btc_operational_audit.js')))}}));
files.set(path.join(sourceDir,'manifest.json'),manifestBytes);
files.set(path.join(sourceDir,'status.json'),Buffer.from(JSON.stringify({phase:'observing'})));
files.set(path.join(sourceDir,'samples.jsonl'),Buffer.from([row(0,healthy),row(60,{...healthy,at:at(60)})].map(x=>JSON.stringify(x)).join('\n')+'\n'));
const fakeFs={readFileSync(file){assert(files.has(file),'Unexpected read '+file);return files.get(file);},statSync:file=>({size:files.get(file).length}),existsSync:file=>files.has(file)||directories.has(file),mkdirSync:dir=>directories.add(dir),writeFileSync(file,bytes,options){assert.equal(options.flag,'wx');assert(!files.has(file));files.set(file,Buffer.from(bytes));}};
let now=start+120000;class Clock extends Date{static now(){return now;}}
const context={require:name=>name==='node:fs'?fakeFs:name==='./report_btc_operational_audit'?require('../scripts/report_btc_operational_audit'):require(name),__dirname:scriptDir,__filename:path.join(scriptDir,'review_btc_operational_audit.js'),module:{exports:{}},console:{log:value=>logs.push(JSON.parse(value))},Buffer,Date:Clock};
vm.createContext(context);vm.runInContext(files.get(context.__filename).toString(),context);
const run=()=>vm.runInContext(`main('${session}')`,context);
run();assert.equal(logs.at(-1).partial,true);const firstDir=logs.at(-1).directory;run();assert.equal(logs.at(-1).directory,firstDir);
const resultFile=path.join(firstDir,'report.json'),good=files.get(resultFile);files.set(resultFile,Buffer.from('changed'));
assert.throws(run,/incomplete\/changed/);files.set(resultFile,good);
// A completed status alone must not unlock a completed review before deadline.
files.set(path.join(sourceDir,'status.json'),Buffer.from(JSON.stringify({phase:'completed'})));run();assert.equal(logs.at(-1).partial,true);
now=start+86400000;
const finalRows=[row(0,healthy),row(86380,{...healthy,at:at(86380)})],input=Buffer.from(finalRows.map(x=>JSON.stringify(x)).join('\n')+'\n');
files.set(path.join(sourceDir,'samples.jsonl'),input);
const originalResult=Buffer.from(JSON.stringify(require('../scripts/report_btc_operational_audit').summarize(finalRows,manifest),null,2)+'\n');
files.set(path.join(sourceDir,'report.json'),originalResult);
const proof={manifestHash:sha(manifestBytes),inputHash:sha(input),resultHash:'incorrect',sources:JSON.parse(manifestBytes).sources};
files.set(path.join(sourceDir,'report.receipt.json'),Buffer.from(JSON.stringify(proof)));assert.throws(run,/receipt mismatch/);
proof.resultHash=sha(originalResult);files.set(path.join(sourceDir,'report.receipt.json'),Buffer.from(JSON.stringify(proof)));
run();assert.equal(logs.at(-1).partial,false);assert.notEqual(logs.at(-1).directory,firstDir);
assert(files.has(path.join(logs.at(-1).directory,'review-source.js')));run();assert.equal(logs.at(-1).partial,false);
console.log('Operational review: isolated immutable reuse, tamper refusal, deadline gating, completion receipts and source copy passed');
