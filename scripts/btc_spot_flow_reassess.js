const fs=require('fs'),path=require('path'),crypto=require('crypto');
const edge=require('./btc_spot_flow_edge_audit'),quality=require('./btc_spot_execution_quality');
const BASE=path.resolve(__dirname,'../reports/research-campaigns'),DIR=path.join(BASE,'btc-spot-flow-followup-v1'),DAY=86400000;
const read=f=>JSON.parse(fs.readFileSync(f)),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'),once=(f,x)=>fs.writeFileSync(f,JSON.stringify(x,null,2),{flag:'wx'});
const codeHash=()=>hash(fs.readFileSync(__filename,'utf8'));
function evaluateReadiness({nowMs,lastAssessedMs,acceptedMinutes,lastAcceptedMinutes,eligibleDays,firstEligibleDay,collectionEndMs,minimumNewMinutes=720}){
 if(![nowMs,lastAssessedMs,collectionEndMs].every(Number.isFinite)||![acceptedMinutes,lastAcceptedMinutes,eligibleDays].every(Number.isSafeInteger))throw Error('Invalid readiness inputs');
 const today=Math.floor(nowMs/DAY),lastDay=Math.floor(lastAssessedMs/DAY),newMinutes=acceptedMinutes-lastAcceptedMinutes;
 const expired=nowMs>=collectionEndMs,backwards=newMinutes<0;
 const dayCapacity=Number.isSafeInteger(firstEligibleDay)?Math.max(0,Math.floor(collectionEndMs/DAY)-firstEligibleDay+1):0;
 return {shouldAssess:!expired&&!backwards&&today>lastDay&&newMinutes>=minimumNewMinutes,
  reason:expired?'COLLECTION_WINDOW_ENDED':backwards?'PUBLICATION_EVIDENCE_REGRESSED':today<=lastDay?'ALREADY_ASSESSED_THIS_UTC_DAY':newMinutes<minimumNewMinutes?'INSUFFICIENT_NEW_PUBLICATION_EVIDENCE':'READY_FOR_UNCHANGED_RULE_CHECKPOINT',
  newPublishedMinutes:newMinutes,eligibleDays,minimumDays:14,additionalEligibleDaysNeeded:Math.max(0,14-eligibleDays),collectionEnd:new Date(collectionEndMs).toISOString(),
  maximumCalendarDaysByDeadline:dayCapacity,collectionWindowInsufficient:dayCapacity<14,
  earliestPossibleFourteenthDay:Number.isSafeInteger(firstEligibleDay)?new Date((firstEligibleDay+13)*DAY).toISOString().slice(0,10):null,
  note:'Calendar capacity is an optimistic upper bound, not a promise of valid data or enough signals. Repeated 70/30 checkpoints are descriptive, not independent validation.'};
}
function feeStatus(profile){
 if(!profile)return {confirmed:false,reason:'Account entity and actual fees have not been supplied.'};
 if(profile.confirmedByUser!==true||!['bybit-global','bybit-eu'].includes(profile.entity)||profile.market!=='spot'||profile.symbol!=='BTCUSDT'||![profile.makerFeePct,profile.takerFeePct].every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw Error('Invalid or unconfirmed research fee profile; never infer account fees');
 return {confirmed:true,entity:profile.entity,market:profile.market,makerFeePct:profile.makerFeePct,takerFeePct:profile.takerFeePct,reason:'User-supplied profile requires a separately frozen fee-calibrated protocol; it does not rewrite the reference-rate checkpoint.'};
}
function prepare(){
 const file=path.join(DIR,'plan.json');if(fs.existsSync(file))return read(file);if(fs.existsSync(DIR))throw Error('Unplanned followup directory; audit before retry');
 const parent=read(path.join(edge.DIR,'plan.json'));edge.verify(parent);const baseline=read(path.join(edge.DIR,'report.json'));
 const supervisor=read(path.resolve(__dirname,'../config/local/btc-spot-flow-supervisor-runtime.json')),end=Date.parse(supervisor.endsAt);
 if(!Number.isFinite(end)||end<=Date.now())throw Error('No active bounded collection interval');
 const plan={at:new Date().toISOString(),symbol:'BTCUSDT',category:'spot',paperOnly:true,sourceHash:codeHash(),parentPlanHash:hash(parent),baselineReportHash:hash(baseline),collectionEndMs:end,
  minimumNewPublishedMinutes:720,maximumCheckpoints:14,policy:'At most one assessment per new UTC day and only after >=720 additional accepted publication minutes. Freeze each new snapshot; reuse parent features, thresholds, price/flow comparisons, cost scenarios and sample gates without tuning.',
  evidence:'Repeated chronological 70/30 snapshots are monitoring, not fresh validation. No new tactic experiment or holdout access is permitted by this runner.',
  safeguards:['Never extend the collector deadline automatically.','A supplied account fee profile requires separate protocol review; published reference scenarios remain unchanged.','Stop at the existing collection deadline and request review if history/sample requirements cannot be met.']};
 fs.mkdirSync(DIR);fs.mkdirSync(path.join(DIR,'checkpoints'));once(file,plan);once(path.join(DIR,'plan.receipt.json'),{hash:hash(plan)});return plan;
}
function verify(plan){if(hash(plan)!==read(path.join(DIR,'plan.receipt.json')).hash||codeHash()!==plan.sourceHash)throw Error('Frozen followup plan or runner changed');const parent=read(path.join(edge.DIR,'plan.json'));edge.verify(parent);if(hash(parent)!==plan.parentPlanHash||hash(read(path.join(edge.DIR,'report.json')))!==plan.baselineReportHash)throw Error('Frozen parent evidence changed');}
function status(value){const temp=path.join(DIR,'status.tmp-'+process.pid);fs.writeFileSync(temp,JSON.stringify(value,null,2));fs.renameSync(temp,path.join(DIR,'status.json'));}
async function main(){
 const plan=prepare();verify(plan);const lock=path.join(DIR,'worker.lock');once(lock,{pid:process.pid,at:new Date().toISOString()});
 try{
  const now=Date.now(),baseline=read(path.join(edge.DIR,'report.json')),checkpoints=fs.readdirSync(path.join(DIR,'checkpoints')).filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  if(checkpoints.length>plan.maximumCheckpoints)throw Error('Checkpoint count bound exceeded');
  const previous=checkpoints.length?read(path.join(DIR,'checkpoints',checkpoints.at(-1))):baseline;
  const lastAsOf=previous.data.asOfMs,lastCount=previous.publication.counts.acceptedMinutes;
  const profileFile=path.resolve(__dirname,'../config/local/research-execution-profile.json'),fees=feeStatus(fs.existsSync(profileFile)?read(profileFile):null);
  if(now>=plan.collectionEndMs){const result={at:new Date().toISOString(),phase:'collection-review-required',symbol:'BTCUSDT',paperOnly:true,review:'COLLECTION_WINDOW_ENDED',collectionEnd:new Date(plan.collectionEndMs).toISOString(),strategyExperimentStarted:false,fees};status(result);console.log(JSON.stringify(result));return;}
  const input=await quality.readSpotExecutionAudit({costHurdleBps:24}),assessment={...input.assessment,rows:input.assessment.rows.filter(r=>r.minute+60000<=now&&Math.max(r.lastReceiveTime||0,r.lastBookReceiveTime||0)<=now)};
  const publication=await quality.readSpotPublicationAvailability({assessment,asOfMs:now}),built=edge.buildEpisodes(assessment,publication.availabilityByMinuteMs,now),days=[...new Set(built.rows.map(r=>r.day))].sort((a,b)=>a-b);
  const readiness=evaluateReadiness({nowMs:now,lastAssessedMs:lastAsOf,acceptedMinutes:publication.summary.counts.acceptedMinutes,lastAcceptedMinutes:lastCount,eligibleDays:days.length,firstEligibleDay:days[0],collectionEndMs:plan.collectionEndMs,minimumNewMinutes:plan.minimumNewPublishedMinutes});
  if(readiness.reason==='PUBLICATION_EVIDENCE_REGRESSED')throw Error('Accepted publication evidence decreased; inspect rather than silently replay');
  let report=null;
  if(readiness.shouldAssess){
   if(checkpoints.length>=plan.maximumCheckpoints)throw Error('Maximum checkpoint count reached; review required');
   const date=new Date(now).toISOString().slice(0,10),marker=path.join(DIR,'checkpoints',date+'.started.json');once(marker,{at:new Date().toISOString(),planHash:hash(plan)});
   const snapshot={assessment,availabilityByMinuteMs:publication.availabilityByMinuteMs,asOfMs:now};once(path.join(DIR,'checkpoints',date+'-input.json'),snapshot);once(path.join(DIR,'checkpoints',date+'-input.receipt.json'),{hash:hash(snapshot)});
   const cutDay=days.length?Math.floor(days[0]+.7*(days.at(-1)-days[0]+1)):0,results=edge.analyze(built.rows,cutDay),failures=edge.gate(results,days.length);
   report={at:new Date().toISOString(),symbol:'BTCUSDT',paperOnly:true,validation:'REPEATED_DESCRIPTIVE_SNAPSHOT_NOT_INDEPENDENT_VALIDATION',parentPlanHash:plan.parentPlanHash,inputHash:hash(snapshot),publication:publication.summary,
    data:{asOfMs:now,eligibleDays:days.length,cutDay,outcomeEpisodes:built.rows.length,acceptedFeatureWindows:built.acceptedFeatureWindows,rejected:built.rejected},results,failures,fees,
    comparisonToPrevious:{previousAsOf:new Date(lastAsOf).toISOString(),addedPublishedMinutes:readiness.newPublishedMinutes,addedEligibleDays:days.length-previous.data.eligibleDays},strategyExperimentStarted:false,reservedHoldoutConsumed:false};
   verify(plan);once(path.join(DIR,'checkpoints',date+'.json'),report);
  }
  const output={at:new Date().toISOString(),phase:report?'checkpoint-complete':'waiting-for-data',symbol:'BTCUSDT',paperOnly:true,readiness,fees,checkpointWritten:!!report,checkpointCount:checkpoints.length+Number(!!report),strategyExperimentStarted:false,
   review:readiness.collectionWindowInsufficient?'COLLECTION_DEADLINE_REQUIRES_REVIEW':'WAIT_FOR_EVIDENCE',currentEligibleDays:days.length,latestAssessedAsOf:report?.data.asOfMs??lastAsOf};
  status(output);console.log(JSON.stringify(output));
 }finally{fs.unlinkSync(lock);}
}
if(require.main===module)main().catch(e=>{if(fs.existsSync(DIR)&&e.code!=='EEXIST')status({at:new Date().toISOString(),phase:'failed',paperOnly:true,error:e.message});console.error(e.stack);process.exitCode=1;});
module.exports={evaluateReadiness,feeStatus,prepare,verify,main,DIR};
