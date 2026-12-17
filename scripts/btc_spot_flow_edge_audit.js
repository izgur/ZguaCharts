const fs=require('fs'),path=require('path'),crypto=require('crypto');
const quality=require('./btc_spot_execution_quality'),stats=require('./btc_entry_quality_metrics'),{buildCostAudit}=require('./btc_execution_cost_audit');
const BASE=path.resolve(__dirname,'../reports/research-campaigns'),DIR=path.join(BASE,'btc-spot-flow-edge-v1'),MINUTE=60000,DAY=86400000;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'),read=f=>JSON.parse(fs.readFileSync(f)),once=(f,x)=>fs.writeFileSync(f,JSON.stringify(x,null,2),{flag:'wx'});
const sourceHash=()=>hash(['btc_spot_flow_edge_audit.js','btc_execution_cost_audit.js','btc_spot_execution_quality.js','btc_entry_quality_metrics.js'].map(f=>[f,fs.readFileSync(path.join(__dirname,f),'utf8')]));
function netBps(entry,exit,feePct,slipBps=2){const f=feePct/100,s=slipBps/10000;return (exit*(1-s)*(1-f)/(entry*(1+s)*(1+f))-1)*10000;}
function features(rows){
 if(rows.length!==16)return null;const last=rows.at(-1),flow=rows.slice(-5);let buy=0,sell=0,depth=0;
 for(const r of flow){if(![r.buyNotional,r.sellNotional,r.meanDepthImbalance].every(Number.isFinite)||r.buyNotional<0||r.sellNotional<0||Math.abs(r.meanDepthImbalance)>1)return null;buy+=r.buyNotional;sell+=r.sellNotional;depth+=r.meanDepthImbalance;}
 if(!(buy+sell>0))return null;return {priceMomentumBps:(last.close/rows[1].open-1)*10000,takerImbalance:(buy-sell)/(buy+sell),depthImbalance:depth/5};
}
function outcome(decision,horizonMinutes,index,asOf){
 const end=decision+horizonMinutes*MINUTE;if(end+MINUTE>asOf)return null;
 for(let t=decision;t<=end;t+=MINUTE){const r=index.get(t);if(!r||r.quality!=='complete'||r.partial!==false)return null;}
 const a=index.get(decision),b=index.get(end);if(a.firstTradeTime-decision<0||b.firstTradeTime-end<0||a.firstTradeTime-decision>5000||b.firstTradeTime-end>5000)return null;
 return {entryTime:decision,exitTime:end,grossBps:(b.open/a.open-1)*10000,netBps:netBps(a.open,b.open,.1),euNetBps:netBps(a.open,b.open,.25),doubleCostNetBps:netBps(a.open,b.open,.2,4),entryProxyLagMs:a.firstTradeTime-decision,exitProxyLagMs:b.firstTradeTime-end};
}
function buildEpisodes(assessment,availability,asOf,horizons=[15,60]){
 const index=new Map(assessment.rows.map(r=>[r.minute,r])),decisions=assessment.rows.filter(r=>r.minute%900000===0&&r.minute+MINUTE<=asOf).map(r=>({opportunityId:'BTCUSDT:'+r.minute,decisionTimeMs:r.minute}));
 const joins=quality.joinSpotExecutionOpportunities({assessment,opportunities:decisions,availabilityByMinuteMs:availability,windowMinutes:16,lagMinutes:1,maxAgeMs:20*MINUTE}),rejected={},rows=[];
 for(const j of joins){if(!j.accepted){rejected[j.rejectionReason]=(rejected[j.rejectionReason]||0)+1;continue;}
  const f=features(j.minutes);if(!f){rejected.invalidFlowFeatures=(rejected.invalidFlowFeatures||0)+1;continue;}
  for(const horizon of horizons){const o=outcome(j.decisionTimeMs,horizon,index,asOf);if(!o){rejected['incompleteOutcome'+horizon]=(rejected['incompleteOutcome'+horizon]||0)+1;continue;}
   const day=Math.floor(j.decisionTimeMs/DAY),bin=f.priceMomentumBps<5?'small':f.priceMomentumBps<15?'medium':'large';
   rows.push({decisionTime:j.decisionTimeMs,horizon,...f,...o,day,week:day,stratum:day+':'+bin});
  }
 }
 return {decisions:decisions.length,acceptedFeatureWindows:joins.filter(j=>j.accepted).length,rejected,rows};
}
function groupMetrics(rows){return {episodes:rows.length,days:new Set(rows.map(r=>r.day)).size,meanGrossBps:stats.mean(rows.map(r=>r.grossBps)),meanNetBps:stats.mean(rows.map(r=>r.netBps)),meanEuNetBps:stats.mean(rows.map(r=>r.euNetBps)),meanDoubleCostNetBps:stats.mean(rows.map(r=>r.doubleCostNetBps))};}
function analyze(rows,cutDay){
 const out=[];for(const horizon of [15,60])for(const part of ['training','validation']){
  const subset=rows.filter(r=>r.horizon===horizon&&(part==='training'?r.exitTime<cutDay*DAY:r.entryTime>=cutDay*DAY)),pricePool=subset.filter(r=>r.priceMomentumBps>=0);
  const baseline=stats.nonoverlap(pricePool),filtered=stats.nonoverlap(pricePool.filter(r=>r.takerImbalance>=.5&&r.depthImbalance>0)),flowOnly=stats.nonoverlap(subset.filter(r=>r.takerImbalance>=.5&&r.depthImbalance>0));
  const comparison=stats.compare(filtered,pricePool,`flow-${horizon}-${part}`,{draws:100,alpha:.025});
  comparison.note='Exact UTC-day and fixed price-momentum-bin matching; same outcome proxies/costs, nonoverlap per draw. Bootstrap blocks are UTC DAYS, not weeks. Reused observational data, not proof of executable fills.';
  if(comparison.excessInterval)comparison.excessInterval.method='Paired UTC-day and benchmark-draw resampling';
  out.push({horizonMinutes:horizon,part,priceOnly:groupMetrics(baseline),pricePlusFlow:groupMetrics(filtered),flowOnly:groupMetrics(flowOnly),comparison,
   absoluteInterval:stats.weeklyInterval(filtered,'netBps',.025,stats.seed(horizon+part+':absolute'))});
 }return out;
}
function gate(results,days){
 const reasons=[];if(days<14)reasons.push('insufficient_publication_proven_days');
 for(const r of results){const minimum=r.part==='training'?100:50,minimumDays=r.part==='training'?7:3;
  if(r.pricePlusFlow.episodes<minimum||r.pricePlusFlow.days<minimumDays)reasons.push(`${r.horizonMinutes}-${r.part}:insufficient_samples`);
  if(!(r.absoluteInterval.lower>0))reasons.push(`${r.horizonMinutes}-${r.part}:no_positive_net_lower_bound`);
  if(!r.comparison.available||!(r.comparison.excessInterval.lower>0))reasons.push(`${r.horizonMinutes}-${r.part}:no_incremental_flow_lower_bound`);
 }reasons.push('actual_account_fees_unconfirmed');return reasons;
}
function prepare(){
 const file=path.join(DIR,'plan.json');if(fs.existsSync(file))return read(file);if(fs.existsSync(DIR))throw Error('Unplanned flow audit exists');
 const plan={at:new Date().toISOString(),asOfMs:Date.now(),symbol:'BTCUSDT',category:'spot',paperOnly:true,sourceHash:sourceHash(),signalTimeframe:'15m',intendedTactic:'Btc15mPriceFlowConfirmationV1',horizonsMinutes:[15,60],
  join:{windowMinutes:16,lagMinutes:1,maxAgeMs:20*MINUTE},flowWindowMinutes:5,takerImbalanceThreshold:.5,depthThreshold:0,priceBinsBps:[5,15],
  method:'Fixed price-up baseline versus same baseline plus positive five-minute taker/depth imbalance. Flow-only disclosed. No threshold fitting; chronological UTC-day 70/30 split with outcomes crossing split excluded. Every feature minute requires a unique hash-matching publication receipt before ORIGINAL decision.',
  outcome:'First-trade proxies at decision/exit minute, each within five seconds, complete intervening minutes. Not executable bid/ask fills. Apply 0.1% global-reference fees plus 2bps slippage per side; show EU 0.25% sensitivity separately, not as the user account rate.',
  eligibility:'At least 14 distinct publication-proven episode days; >=100/50 train/validation filtered episodes and >=7/3 respective days. Positive day-block adjusted net and incremental lower bounds. Account fees must be confirmed. Otherwise no tactic experiment starts.',
  safeguards:['No perpetual/spot mixing, fabricated earlier flow, present-day joins to 2025 candles, or guaranteed maker fills.','Earlier raw minutes without receipt evidence are excluded.','No existing validation/final-holdout access, candidate changes, leverage or live orders.']};
 fs.mkdirSync(DIR);once(file,plan);once(path.join(DIR,'plan.receipt.json'),{hash:hash(plan)});return plan;
}
function verify(plan){if(hash(plan)!==read(path.join(DIR,'plan.receipt.json')).hash||sourceHash()!==plan.sourceHash)throw Error('Frozen flow audit code/plan changed');}
async function main(){
 const plan=prepare();verify(plan);if(fs.existsSync(path.join(DIR,'report.json'))){console.log('Completed flow audit preserved');return;}
 once(path.join(DIR,'started.json'),{at:new Date().toISOString(),pid:process.pid});
 const input=await quality.readSpotExecutionAudit({costHurdleBps:24}),assessment={...input.assessment,rows:input.assessment.rows.filter(r=>r.minute+MINUTE<=plan.asOfMs&&Math.max(r.lastReceiveTime||0,r.lastBookReceiveTime||0)<=plan.asOfMs)};
 const publication=await quality.readSpotPublicationAvailability({assessment,asOfMs:plan.asOfMs});
 const snapshot={assessment,availabilityByMinuteMs:publication.availabilityByMinuteMs,asOfMs:plan.asOfMs};once(path.join(DIR,'input-snapshot.json'),snapshot);once(path.join(DIR,'input.receipt.json'),{hash:hash(snapshot)});
 const multi=read(path.resolve(__dirname,'../config/local/paper-candidates.json')),costs=buildCostAudit(quality.summarize(assessment,{costHurdleBps:24}),publication.summary,multi);once(path.join(DIR,'execution-cost-audit.json'),costs);
 const built=buildEpisodes(assessment,publication.availabilityByMinuteMs,plan.asOfMs),days=[...new Set(built.rows.map(r=>r.day))].sort((a,b)=>a-b),cutDay=days.length?Math.floor(days[0]+.7*(days.at(-1)-days[0]+1)):0;
 const results=analyze(built.rows,cutDay),failures=gate(results,days.length);verify(plan);
 const report={at:new Date().toISOString(),symbol:'BTCUSDT',paperOnly:true,validation:'EXPLORATORY_RECORDED_FLOW_ONLY',publication:publication.summary,data:{asOfMs:plan.asOfMs,eligibleDays:days.length,cutDay,decisions:built.decisions,acceptedFeatureWindows:built.acceptedFeatureWindows,rejected:built.rejected,outcomeEpisodes:built.rows.length},results,failures,
  strategyExperimentStarted:false,review:'NO_TACTIC_ADVANCEMENT_WITHOUT_EVIDENCE_AND_FEE_CONFIRMATION',reservedHoldoutConsumed:false,notes:['No new live strategy test. Existing collectors continue separately.','Zero or small validation samples are not evidence of a profitable/unprofitable flow tactic.','The account fee/entity is unresolved; published-rate scenarios do not verify it.']};
 once(path.join(DIR,'report.json'),report);once(path.join(DIR,'status.json'),{at:report.at,phase:'complete',paperOnly:true,symbol:'BTCUSDT',review:report.review,eligibleDays:days.length,strategyExperimentStarted:false});
 console.log(JSON.stringify({directory:DIR,data:report.data,failures,publication:publication.summary.counts,results:results.map(r=>({horizon:r.horizonMinutes,part:r.part,priceOnly:r.priceOnly,filtered:r.pricePlusFlow}))}));
}
if(require.main===module)main().catch(e=>{if(fs.existsSync(DIR)&&!fs.existsSync(path.join(DIR,'report.json')))fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase:'failed',paperOnly:true,error:e.message},null,2));console.error(e.stack);process.exitCode=1;});
module.exports={netBps,features,outcome,buildEpisodes,groupMetrics,analyze,gate,prepare,verify,main,DIR};
