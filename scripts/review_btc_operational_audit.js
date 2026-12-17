'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {summarize}=require('./report_btc_operational_audit');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function review(rows,manifest,completed=false){
 const original=summarize(rows,manifest),timingArtefacts=[],readFailures=[],healthWarnings=[],transitions=[];let previous=null;
 for(const row of rows){
  const start=Date.parse(row.at),duration=row.sampleDurationSeconds;
  const end=Number.isFinite(duration)&&duration>=0?start+duration*1000:start;
  for(const [role,f]of Object.entries(row.feeds||{})){
   const prior=previous?.feeds?.[role];
   if(Number.isInteger(prior?.pid)&&Number.isInteger(f.pid)&&prior.pid!==f.pid)transitions.push({at:row.at,role,fromPid:prior.pid,toPid:f.pid});
   const status=Date.parse(f.at),message=Date.parse(f.lastMessageAt);
   if(Number.isFinite(status)&&status>start+5000&&status<=end+5000)timingArtefacts.push({at:row.at,role,statusAt:f.at,sampleDurationSeconds:duration,reason:'Status updated during the polling window; not evidence of a future clock or collector failure.'});
   if(f.error||f.missing)readFailures.push({at:row.at,role,error:f.error||'missing status',meaning:'Observer could not read status; collector failure not established.'});
   if(f.attentionRequired===true||f.connected===false||(Number.isFinite(status)&&(end-status>(role==='paper'?600000:120000)||status>end+5000))||(Number.isFinite(message)&&end-message>60000))healthWarnings.push({at:row.at,role,statusAt:f.at,connected:f.connected,attentionRequired:f.attentionRequired});
  }
  previous=row;
 }
 return {version:1,symbol:'BTCUSDT',paperOnly:true,localOnly:true,kind:'separate-operational-review',partial:!completed||Date.parse(rows.at(-1)?.at)<Date.parse(manifest.endsAt)-90000,
  firstSample:rows[0]?.at||null,lastSample:rows.at(-1)?.at||null,scheduledEnd:manifest.endsAt,
  originalSummary:original,timingArtefacts,observerReadFailures:readFailures,pollEndHealthWarnings:healthWarnings,workerTransitions:transitions,
  conclusion:healthWarnings.length?'Review individual polling-window health warnings; causation remains unproven.':'No collector health failure demonstrated in the sampled status evidence; original timing warnings include polling artefacts.',
  limitations:['This additive interpretation does not rewrite original evidence, pinned source or the final audit report.','Poll end is approximated from sample start plus measured duration, not an exact per-file observation timestamp.','Read errors and unobserved short outages remain missing evidence. Missing status PIDs are not treated as worker transitions; original transition flags are preserved inside originalSummary.','No raw-trade completeness, strategy profitability or causal resource attribution is established.','Do not interpret original pressure/warning co-occurrence as a collector fault before accounting for these timing artefacts.']};
}
function main(session){
 if(!/^\d{8}T\d{6}Z$/.test(session||''))throw Error('Explicit audit session required');
 const root=path.resolve(__dirname,'..'),source=path.join(root,'reports/research-campaigns/btc-operational-audit-v1',session);
 const manifestBytes=fs.readFileSync(path.join(source,'manifest.json')),manifest=JSON.parse(manifestBytes);
 if(manifest.symbol!=='BTCUSDT'||!manifest.paperOnly||!manifest.localOnly)throw Error('Invalid audit scope');
 for(const [k,f]of [['sampler','watch-btc-operational-audit.ps1'],['reporter','report_btc_operational_audit.js']])if(hash(fs.readFileSync(path.join(__dirname,f)))!==manifest.sources[k])throw Error('Pinned audit source mismatch');
 const file=path.join(source,'samples.jsonl');if(fs.statSync(file).size>33554432)throw Error('Audit input oversized');
 const raw=fs.readFileSync(file),last=raw.lastIndexOf(10);if(last<0)throw Error('No complete samples');
 const input=raw.subarray(0,last+1),rows=input.toString('utf8').trim().split('\n').map(JSON.parse);
 if(rows.length>1441)throw Error('Audit count oversized');
 const statusFile=path.join(source,'status.json');if(fs.statSync(statusFile).size>65536)throw Error('Audit status oversized');
 const status=JSON.parse(fs.readFileSync(statusFile));let completionReceipt=null;
 const completed=status.phase==='completed'&&Date.now()>=Date.parse(manifest.endsAt);
 if(completed){
  const receiptFile=path.join(source,'report.receipt.json'),resultFile=path.join(source,'report.json');
  if(fs.statSync(receiptFile).size>65536||fs.statSync(resultFile).size>33554432)throw Error('Final audit proof oversized');
  completionReceipt=JSON.parse(fs.readFileSync(receiptFile));
  if(completionReceipt.inputHash!==hash(input)||completionReceipt.manifestHash!==hash(manifestBytes)||completionReceipt.resultHash!==hash(fs.readFileSync(resultFile))||JSON.stringify(completionReceipt.sources)!==JSON.stringify(manifest.sources))throw Error('Final audit receipt mismatch');
 }
 const result=JSON.stringify(review(rows,manifest,completed),null,2)+'\n';
 const reviewSource=fs.readFileSync(__filename),sourceHash=hash(reviewSource);
 const receipt=JSON.stringify({manifestHash:hash(manifestBytes),inputHash:hash(input),resultHash:hash(result),reviewSourceHash:sourceHash,originalSources:manifest.sources,completionReceipt},null,2)+'\n';
 const dir=path.join(root,'reports/research-campaigns/btc-operational-review-v1',session+'-'+hash(input).slice(0,16)+'-'+sourceHash.slice(0,12)+(completed?'-completed':'-partial'));
 if(fs.existsSync(dir)){
  for(const [name,bytes]of [['manifest.json',manifestBytes],['input.jsonl',input],['report.json',result],['receipt.json',receipt],['review-source.js',reviewSource]])if(!fs.existsSync(path.join(dir,name))||!fs.readFileSync(path.join(dir,name)).equals(Buffer.from(bytes)))throw Error('Existing review is incomplete/changed; preserve for audit');
 }else{
  fs.mkdirSync(dir,{recursive:true});for(const [name,bytes]of [['manifest.json',manifestBytes],['input.jsonl',input],['report.json',result],['receipt.json',receipt],['review-source.js',reviewSource]])fs.writeFileSync(path.join(dir,name),bytes,{flag:'wx'});
 }
 const r=JSON.parse(result);console.log(JSON.stringify({directory:dir,partial:r.partial,samples:rows.length,timingArtefacts:r.timingArtefacts.length,readFailures:r.observerReadFailures.length,healthWarnings:r.pollEndHealthWarnings.length,conclusion:r.conclusion}));
}
if(require.main===module)main(process.argv[2]);
module.exports={review};
