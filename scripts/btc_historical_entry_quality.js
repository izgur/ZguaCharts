const fs=require('fs'),path=require('path'),crypto=require('crypto');
const audit=require('./btc_historical_engine_audit'),stats=require('./btc_entry_quality_metrics'),v4=require('./btc_entry_comparison_v4'),{regime}=require('./btc15m_entry_rules');
const ROOT=path.resolve(__dirname,'..'),BASE=path.join(ROOT,'reports/research-campaigns'),DIR=path.join(BASE,'btc-entry-quality-v1'),SOURCE=path.join(BASE,'btc-entry-comparison-v4');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'),digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f)),once=(f,x)=>fs.writeFileSync(f,JSON.stringify(x,null,2),{flag:'wx'});
const CODE=['btc_historical_entry_quality.js','btc_historical_engine_audit.js','btc_entry_quality_metrics.js'];
const codeHash=()=>hash(CODE.map(f=>[f,digest(fs.readFileSync(path.join(__dirname,f)))]));
function status(phase,extra={}){fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase,symbol:'BTCUSDT',paperOnly:true,...extra},null,2));}
function prepare(){
 const file=path.join(DIR,'plan.json');if(fs.existsSync(file))return read(file);if(fs.existsSync(DIR))throw Error('Unplanned quality directory requires audit');
 const parent=read(path.join(SOURCE,'plan.json'));v4.verify(parent);
 const cells=parent.jobs.flatMap(j=>parent.blocks.flatMap(b=>parent.stresses.map(s=>`${j.id}-${b.name}-${s.id}.json`)));
 const receipts=Object.fromEntries(cells.map(f=>[f,digest(fs.readFileSync(path.join(SOURCE,f)))]));
 const plan={at:new Date().toISOString(),symbol:'BTCUSDT',paperOnly:true,sourceHash:codeHash(),parentPlanHash:hash(parent),inputHash:parent.inputHash,receipts,
  jobs:parent.jobs.map(j=>({id:j.id,timeframe:j.timeframe,tactic:j.tactic})),blocks:parent.blocks,horizons:[1,4,16],primaryHorizon:4,benchmarkDraws:100,bootstrapReplicates:5000,alpha:.05/54,
  policy:'Historical diagnostic only. All nine existing V4 entry rules, three fixed horizons and two reused blocks. Long spot, next-open entry and exit. No fitted thresholds, extra data download, new signal search, live order or reserved stage.',
  samples:'Greedy chronological nonoverlap separately for each rule/block/horizon. Censored complete horizons excluded identically from signal and benchmark pools. At least 30 nonoverlapping signals and six calendar weeks per block.',
  benchmark:'Random and simple fresh-20-high breakout pools; exactly match each signal calendar week and closed-context regime count. 100 fixed seeds, nonoverlap within draw. At least 80 exact draws; no fallback unmatched sample.',
  gate:'Primary four-signal-bar horizon only. Both reused blocks require positive Bonferroni-adjusted weekly-bootstrap lower bounds for double-cost absolute return and net excess over BOTH matched benchmarks. All 54 tested cells disclosed; other horizons cannot rescue primary failure.',
  excursions:'High/low favorable/adverse excursions before fixed exit are retrospective descriptions, not realizable profits, signal inputs or optimized exit prices.',
  exits:[{id:'time-capped-baseline',params:{}},{id:'two-R-target',params:{trailingActivationR:100000,breakEvenAtR:100000}},{id:'trail-1.5ATR',params:{researchExitMode:'adaptive',captureTrailMultiplier:1.5}}],
  exitPolicy:'Run three fixed existing-engine exit variants only for entry rules passing both primary-horizon blocks. All retain existing protective and soft exits and a four-signal-bar time cap. Same risk/costs; no ideal intrabar fills. Compare both blocks and all three original cost/delay conditions; no automatic winning-exit selection.',
  freshData:'If and only if eligible, save a future-protocol proposal for review, not a validation result. Earliest start next UTC day; maximum 84 days, minimum 100 completed trades; frozen rule/exit required before collection. Existing reserved holdout remains unopened.'};
 fs.mkdirSync(DIR);once(file,plan);once(path.join(DIR,'plan.receipt.json'),{hash:hash(plan)});return plan;
}
function verify(plan){
 if(hash(plan)!==read(path.join(DIR,'plan.receipt.json')).hash||codeHash()!==plan.sourceHash)throw Error('Frozen historical diagnostic changed');
 const parent=read(path.join(SOURCE,'plan.json'));v4.verify(parent);if(hash(parent)!==plan.parentPlanHash)throw Error('Parent plan changed');
 for(const [f,h]of Object.entries(plan.receipts))if(digest(fs.readFileSync(path.join(SOURCE,f)))!==h)throw Error('Frozen source result changed: '+f);
 return parent;
}
function buildFrame(tf,block,parent,execution){
 const job=parent.jobs.find(j=>j.timeframe===tf),engine=path.join(SOURCE,tf,'engine'),p=require(path.join(engine,'core/research/btcProtocol')),bt=require(path.join(engine,'core/backtest'));
 const lower=execution.filter(b=>b.time>=block.from-p.POLICY.warmupSeconds&&b.time<block.to);p.validateBars(lower,300,block.from-p.POLICY.warmupSeconds,block.to);
 const candles=audit.aggregate(lower,job.seconds);if(hash(candles)!==hash(p.aggregate(lower,job.seconds)))throw Error('Independent aggregation differs');
 const frameCache=new Map();bt.runBacktestOnCandles({source:'bybit_spot',symbol:'BTCUSDT',strategy:job.candidate.strategy,interval:tf,executionInterval:'5m',candles,executionCandles:lower,tradeStartTime:block.from,frameCache,
  customEntry:()=>({passed:false,side:'long',blockers:['diagnostic-no-trading']}),params:{...job.candidate.params,strictResearch:true,shortMode:false,riskPct:.0025,maxPositionPct:100,maxNotional:10000,accountEquity:10000,feePct:.1,slippagePct:.02,fillModel:'next-open'}});
 const frame=frameCache.values().next().value;if(!frame)throw Error('No causal feature frame');
 const points=frame.map((b,i)=>({b,regime:regime(b),simple:i>0&&b.close>b.priorHigh20&&frame[i-1].close<=b.priorHigh20})).filter(x=>x.b.time>=block.from&&x.b.time<block.to&&x.regime!=='unknown');
 return {points,map:new Map(lower.filter(b=>b.time>=block.from).map(b=>[b.time,b])),seconds:job.seconds};
}
function qualityCell(job,block,horizon,plan,context){
 const source=read(path.join(SOURCE,`${job.id}-${block.name}-base.json`)),opportunities=source.opportunities.filter(o=>o.qualified),times=new Set(opportunities.map(o=>o.signalTime));
 const pool=context.points.map(x=>({simple:x.simple,row:stats.episode(x.b.time,context.seconds,horizon,x.regime,context.map,block.to)})).filter(x=>x.row);
 const complete=pool.filter(x=>times.has(x.row.signalTime)).map(x=>x.row),actual=stats.nonoverlap(complete),signal=stats.summary(actual);
 const id=`${job.id}-${block.name}-${horizon}`,random=stats.compare(actual,pool.map(x=>x.row),id+':random',{draws:plan.benchmarkDraws,alpha:plan.alpha}),simple=stats.compare(actual,pool.filter(x=>x.simple).map(x=>x.row),id+':simple',{draws:plan.benchmarkDraws,alpha:plan.alpha});
 const result={id:job.id,tactic:job.tactic,timeframe:job.timeframe,block:block.name,horizonBars:horizon,horizonSeconds:horizon*context.seconds,signal,
  qualifiedBeforeCensoring:opportunities.length,censoredOrUnknownContext:opportunities.length-complete.length,overlapRemoved:complete.length-actual.length,
  absoluteDoubleCostInterval:stats.weeklyInterval(actual,'doubleCostNetBps',plan.alpha,stats.seed(id+':absolute'),plan.bootstrapReplicates),benchmarks:{random,simple},
  note:'Equal unit spot cash returns, not risk-sized strategy/account returns. Excursions are not attainable exits.'};
 result.screenFailures=stats.screen(result);return {result,episodes:actual};
}
function runExits(eligible,parent,execution,plan,evaluate=v4.evaluate,save=(file,row)=>once(path.join(DIR,file),row)){
 const rows=[];
 for(const id of eligible){const job=parent.jobs.find(j=>j.id===id);for(const exit of plan.exits){
  const params={...job.candidate.params,...exit.params,maxHoldBars:plan.primaryHorizon,minHoldBars:0};if(exit.id==='two-R-target')params.takeProfitAtr=params.initialStopAtrMultiplier*2;
  const variant={...job,candidate:{...job.candidate,params}};
  for(const block of parent.blocks)for(const stress of parent.stresses){const r=evaluate(variant,block,stress,parent,execution,path.join(SOURCE,job.timeframe,'engine'));save(`exit-${id}-${exit.id}-${block.name}-${stress.id}.json`,r);rows.push({id,exit:exit.id,block:block.name,stress:stress.id,metrics:r.metrics,screenFailures:r.screenFailures});}
 }}return rows;
}
function main(){
 const plan=prepare(),parent=verify(plan);if(fs.existsSync(path.join(DIR,'report.json'))){console.log('Completed historical diagnostics preserved');return;}
 once(path.join(DIR,'started.json'),{at:new Date().toISOString(),pid:process.pid,planHash:hash(plan)});
 const input=read(path.join(BASE,'btc-fixed-history-v1/4h/input.json'));if(hash(input)!==plan.inputHash)throw Error('Historical input hash mismatch');
 status('engine-audit');const fixtures=[];
 for(const [tf,seconds,warmup]of [['15m',900,400],['1h',3600,400],['4h',14400,600]])for(const mode of ['both-touched','gap-stop','entry-bar-stop'])fixtures.push(audit.fixture(path.join(SOURCE,tf,'engine'),tf,seconds,warmup,mode));
 const audits=[];
 for(const job of parent.jobs){const p=require(path.join(SOURCE,job.timeframe,'engine/core/research/btcProtocol'));for(const block of parent.blocks)for(const stress of parent.stresses){
  const cell=read(path.join(SOURCE,`${job.id}-${block.name}-${stress.id}.json`));audits.push(audit.auditCell(cell,job,parent,input.execution,p.POLICY.warmupSeconds));
 }}once(path.join(DIR,'engine-audit.json'),{at:new Date().toISOString(),ok:true,fixtures,audits,limitations:['ATR is EMA-smoothed, not Wilder-smoothed.','Risk budget excludes gap loss and fees; 0.25% is not a guaranteed maximum loss.','5m OHLC cannot reveal intrabar order; protective stop wins ties.','Forced endpoint marks are not causal actionable exits.','Historical candle data do not prove queue fills or available market depth.']});
 const results=[];
 for(const tf of ['15m','1h','4h'])for(const block of parent.blocks){
  const context=buildFrame(tf,block,parent,input.execution);
  for(const job of parent.jobs.filter(j=>j.timeframe===tf))for(const horizon of plan.horizons){
   status('historical-entry-quality',{done:results.length,total:54,job:job.id,block:block.name,horizon});
   const cell=qualityCell(job,block,horizon,plan,context);once(path.join(DIR,`${job.id}-${block.name}-${horizon}.json`),cell);results.push(cell.result);
  }
 }
 const eligible=plan.jobs.filter(j=>results.filter(r=>r.id===j.id&&r.horizonBars===plan.primaryHorizon).length===2&&results.filter(r=>r.id===j.id&&r.horizonBars===plan.primaryHorizon).every(r=>!r.screenFailures.length)).map(j=>j.id);
 status('conditional-exit-comparison',{eligible});const exits=runExits(eligible,parent,input.execution,plan);
 const freshProposal={at:new Date().toISOString(),paperOnly:true,status:eligible.length?'REVIEW_REQUIRED_NOT_STARTED':'BLOCKED_NO_ELIGIBLE_ENTRY',eligible,
  notBefore:new Date((Math.floor(Date.now()/86400000)+1)*86400000).toISOString(),maximumObservationDays:84,minimumCompletedTrades:100,
  requirements:['Freeze entry, exit and costs before any fresh assessment.','Use only BTCUSDT and the intended signal timeframe.','Report all prior tests and selection bias.','Require positive net, PF >=1.2, DD <=15%, adequate independent time blocks and cost/delay robustness.','No automatic live orders or promotion. Existing final holdout remains untouched.'],
  note:'This is a proposal only. No future assessment worker, reserved validation or final holdout is launched.'};
 once(path.join(DIR,'fresh-data-protocol-proposal.json'),freshProposal);verify(plan);
 const report={at:new Date().toISOString(),symbol:'BTCUSDT',paperOnly:true,validation:'REUSED_DEVELOPMENT_ONLY',engineAudit:{ok:true,cells:audits.length,trades:audits.reduce((n,a)=>n+a.trades,0),fixtures:fixtures.length},results,eligible,exits,
  exitComparison:eligible.length?'COMPLETED_EXPLORATORY_ONLY':'SKIPPED_NO_ENTRY_EDGE',freshAssessmentStarted:false,reservedHoldoutConsumed:false,
  review:eligible.length?'REVIEW_FRESH_PROTOCOL_BEFORE_ADVANCEMENT':'NO_BENCHMARK_QUALIFIED_ENTRY',notes:['No new live-data strategy test was launched.','Historical outcome/benchmark diagnostics are not independent validation.','Overlapping strategy variants and horizons are not extra independent trades.']};
 once(path.join(DIR,'report.json'),report);status('complete',{done:54,total:54,eligible,review:report.review});console.log(JSON.stringify({directory:DIR,engineAudit:report.engineAudit,eligible,exitComparison:report.exitComparison,primary:results.filter(r=>r.horizonBars===4).map(r=>({id:r.id,block:r.block,signal:r.signal,failures:r.screenFailures}))}));
}
if(require.main===module){try{if(process.argv.length>2)throw Error('Historical diagnostic accepts no options or reserved-stage commands');main();}catch(error){if(fs.existsSync(DIR)&&!fs.existsSync(path.join(DIR,'report.json')))status('failed',{error:error.message});console.error(error.stack);process.exitCode=1;}}
module.exports={prepare,verify,qualityCell,runExits,main,DIR};
