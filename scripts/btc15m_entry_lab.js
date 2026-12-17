const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {spawnSync}=require('child_process');
const rules=require('./btc15m_entry_rules');
const {lastRecord}=require('./research_observer_guard');
const ROOT=path.resolve(__dirname,'..'),BASE=path.join(ROOT,'reports/research-campaigns'),DIR=path.join(BASE,'btc15m-entry-location-v3');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex'),hash=value=>digest(JSON.stringify(value));
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const once=(file,value)=>fs.writeFileSync(file,JSON.stringify(value,null,2),{flag:'wx'});
const status=(phase,extra={})=>fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase,symbol:'BTCUSDT',timeframe:'15m',paperOnly:true,...extra},null,2));
function treeHash(dir){const files=[];function walk(folder){for(const name of fs.readdirSync(folder).sort()){const file=path.join(folder,name);if(fs.statSync(file).isDirectory())walk(file);else files.push([path.relative(dir,file).replace(/\\/g,'/'),digest(fs.readFileSync(file))]);}}walk(dir);return hash(files);}
function runnerHash(){return hash(['btc15m_entry_lab.js','btc15m_entry_rules.js','research_observer_guard.js','btc_spot_execution_quality.js','spot_flow_publication.js','collect_btc_spot_flow.js','start-btc-spot-flow.ps1','../cli/research_btc_protocol.js'].map(name=>[name,digest(fs.readFileSync(path.join(__dirname,name)))]));}

function prepare(){
 const file=path.join(DIR,'plan.json');if(fs.existsSync(file))return read(file);
 if(fs.existsSync(DIR))throw Error('Unplanned experiment directory exists; audit rather than overwrite');
 const old=read(path.join(BASE,'btc-exit-lab-v1/plan.json'));
 const originalEngine=path.join(BASE,'btc-exit-lab-v1/15m/engine'),oldCwd=process.cwd();
 try{process.chdir(originalEngine);if(require(path.join(originalEngine,'cli/research_btc_protocol')).codeHash()!==old.engineHashes['15m'])throw Error('Frozen control engine receipt mismatch');}
 finally{process.chdir(oldCwd);}
 const entries=['SqueezeExpansion','TrendPullback'].map(family=>old.jobs.find(j=>j.timeframe==='15m'&&j.mode==='original'&&j.candidate.atrMultiplier===3&&j.candidate.strategy.includes(family)));
 if(entries.some(x=>!x))throw Error('Frozen selective controls missing');
 fs.mkdirSync(DIR);status('preparing');
 const engine=path.join(DIR,'engine');fs.cpSync(originalEngine,engine,{recursive:true});
 const jobs=entries.flatMap((entry,index)=>[
  {id:index?'pullback-control':'breakout-control',tactic:entry.candidate.strategy+'Control15m',family:index?'pullback':'breakout',kind:'control',candidate:entry.candidate,reference:entry.id},
  {id:index?'pullback-location':'breakout-location',tactic:index?'Btc15mPullbackContinuationV3':'Btc15mBreakoutRetestV3',family:index?'pullback':'breakout',kind:index?'pullback-continuation':'breakout-retest',candidate:entry.candidate}
 ]);
 const end=Date.UTC(2025,9,6)/1000,forwardStart=Math.ceil(Date.now()/900000)*900;
 const plan={version:3,createdAt:new Date().toISOString(),symbol:'BTCUSDT',source:'bybit_spot',timeframe:'15m',executionTimeframe:'5m',paperOnly:true,
  jobs,blocks:[{name:'first',from:end-180*86400,to:end-60*86400},{name:'later',from:end-60*86400,to:end}],
  inputHash:old.inputs['4h'],controlReferenceHash:digest(fs.readFileSync(path.join(BASE,'btc-exit-lab-v1/report.json'))),engineHash:treeHash(engine),runnerHash:runnerHash(),
  feePct:.1,slippagePct:.02,riskPct:.0025,minScreenTradesPerBlock:30,
  stresses:[{id:'base',costMultiplier:1,delayBars:0},{id:'double-cost',costMultiplier:2,delayBars:0},{id:'one-signal-bar-delay',costMultiplier:1,delayBars:1}],
  forwardStart,forwardEnd:forwardStart+14*86400,reviewMinUniqueEntries:30,
  hypotheses:{breakout:'Retest within four completed 15m bars of a fresh squeeze breakout; reject chasing more than 0.75 signal ATR beyond the old level. Next-open entry.',
   pullback:'Bullish closed-hour context and EMA alignment; four-bar EMA20 pullback followed by a close above the preceding high, bounded range and extension. Next-open entry.'},
  entryParameters:{breakoutLookback:4,retestAtrTolerance:.25,maxBreakoutExtensionAtr:.75,pullbackLookback:4,maxPullbackRangeAtr:1.5,maxPullbackExtensionAtr:1},
  executionQuality:{windowMinutes:1,lagMinutes:1,maxAgeMs:180000,costHurdleBps:24,policy:'Completed prior-minute aggregate with hash-verified publication receipt before the original decision time; missing evidence rejects the join. No limit-fill assumption.'},
  safeguards:['Exactly four configurations; no parameter search.','Exits and risk match each paired frozen control. Execution-family aliases retain existing exit behavior; tactic names describe intended timeframe, not proven optimality.',
   'Historical blocks are reused development, not independent validation or final holdout.','Forward observation is explicitly unvalidated, not promoted paper trading; it ends in review after fourteen days, even if samples are insufficient.',
   'No live orders, leverage, candidate resets, frozen-engine modifications or reserved stage execution.']};
 once(file,plan);once(path.join(DIR,'plan.receipt.json'),{hash:hash(plan)});return plan;
}
function verify(plan){if(hash(plan)!==read(path.join(DIR,'plan.receipt.json')).hash||plan.runnerHash!==runnerHash()||plan.engineHash!==treeHash(path.join(DIR,'engine')))throw Error('Frozen V3 plan, runner or engine changed');}
function summarize(trades,equity,from){
 let net=0,gross=0,costs=0,wins=0,losses=0,peak=10000,drawdownPct=0;
 for(const t of trades){
  if(![t.entrySignalTime,t.entryFillTime,t.exitFillTime].every(Number.isSafeInteger)||t.entrySignalTime<from)throw Error('Nonfinite or out-of-window trade chronology');
  if(t.entryFillTime<t.entrySignalTime+900||t.exitFillTime<t.entryFillTime)throw Error('Entry or exit chronology violated');
  if(![t.grossPnl,t.netPnl,t.feePaid,t.slippagePaid].every(Number.isFinite))throw Error('Nonfinite trade');
  net+=t.netPnl;gross+=t.grossPnl;costs+=t.feePaid+t.slippagePaid;wins+=Math.max(0,t.netPnl);losses+=Math.max(0,-t.netPnl);
 }
 if(Math.abs(gross-costs-net)>.05)throw Error('Cost reconciliation failed');
 if(equity.some(p=>!Number.isFinite(p.time)||!Number.isFinite(p.equity)||p.equity<=0))throw Error('Nonfinite or insolvent equity');
 for(const point of equity.filter(p=>p.time>=from).sort((a,b)=>a.time-b.time)){peak=Math.max(peak,point.equity);drawdownPct=Math.max(drawdownPct,100*(peak-point.equity)/peak);}
 return {trades:trades.length,net,gross,costs,returnPct:net/100,meanNetPnl:trades.length?net/trades.length:null,
  profitFactor:losses?wins/losses:null,profitFactorUnbounded:losses===0&&wins>0,drawdownPct,netWithoutTopFiveWins:net-trades.map(t=>Math.max(0,t.netPnl)).sort((a,b)=>b-a).slice(0,5).reduce((s,n)=>s+n,0),
  forcedEndTrades:trades.filter(t=>/end of|end-of|end data/i.test(t.exitReason)).length};
}
function runBlock(job,plan,execution,from,to,stress,enginePath=null){
 const engine=enginePath||path.join(DIR,'engine'),p=require(path.join(engine,'core/research/btcProtocol')),bt=require(path.join(engine,'core/backtest')),tactics=require(path.join(engine,'core/strategies/btc15m'));
 const lower=execution.filter(b=>b.time>=from-p.POLICY.warmupSeconds&&b.time<to);
 p.validateBars(lower,300,from-p.POLICY.warmupSeconds,to);
 const signals=p.aggregate(lower,900),inventory=new Map(),actualChecks=new Map(),frameCache=new Map();let normalizedParams;
 const customEntry=(frame,i,state,params)=>{
  normalizedParams=params;const actual=job.kind==='control'?tactics.entry(frame,i,state,params):rules.decision(job.kind,frame,i,state,params),b=frame[i];
  if(b.time>=from&&b.time<to&&!actualChecks.has(b.time))actualChecks.set(b.time,{occupied:!!(state.position||state.pendingEntry),cooldown:state.cooldown>0,actualPassed:actual.passed});
  return actual;
 };
 const r=bt.runBacktestOnCandles({source:'bybit_spot',symbol:'BTCUSDT',strategy:job.candidate.strategy,interval:'15m',executionInterval:'5m',candles:signals,executionCandles:lower,regimeCandles:[],tradeStartTime:from,customEntry,frameCache,
  params:{...job.candidate.params,strictResearch:true,shortMode:false,reversionDirection:'long',accountEquity:10000,riskPct:plan.riskPct,maxPositionPct:100,maxNotional:10000,fillModel:'next-open',feePct:plan.feePct*stress.costMultiplier,slippagePct:plan.slippagePct*stress.costMultiplier,entryDelayBars:stress.delayBars}});
 const enriched=frameCache.values().next().value;
 if(!enriched||!normalizedParams)throw Error('Frozen feature frame unavailable for independent opportunity audit');
 // Count every scored bar independently, including bars skipped by protective exits.
 for(let i=0;i<enriched.length;i++){
  const b=enriched[i];if(b.time<from||b.time>=to)continue;
  const flat={position:null,pendingEntry:null,cooldown:0};
  const setup=job.kind==='control'?tactics.entry(enriched,i,flat,normalizedParams):rules.decision(job.kind,enriched,i,flat,normalizedParams);
  const pattern=job.kind==='control'?(job.family==='breakout'?b.close>b.priorHigh20&&b.close>b.open:(enriched[i-1].low<=enriched[i-1].ema20||b.low<=b.ema20)&&b.close>b.ema20):setup.pattern;
  if(setup.passed&&!pattern)throw Error('Qualified setup missing from opportunity geometry');
  const actual=actualChecks.get(b.time),features=setup.features||rules.features(enriched,i,job.family==='breakout'?b.priorHigh20:null);
  inventory.set(b.time,{opportunityId:job.family+':'+(b.time+900),signalTime:b.time,decisionTime:b.time+900,pattern:!!pattern,qualified:setup.passed,
   engineChecked:!!actual,occupied:actual?.occupied??null,cooldown:actual?.cooldown??null,actualPassed:actual?.actualPassed??false,blockers:setup.blockers,features});
 }
 if(inventory.size!==(to-from)/900)throw Error('Opportunity audit omitted scored signal bars');
 const tradeList=r.tradeList,metrics=summarize(tradeList,[...r.equityCurve,...r.researchRiskCurve],from);
 if(Math.abs(10000+metrics.net-r.equityCurve.at(-1).equity)>.05)throw Error('Cash reconciliation failed');
 const opportunities=[...inventory.values()],qualified=opportunities.filter(o=>o.qualified),filledSignals=new Set(tradeList.map(t=>t.entrySignalTime)),filledDecisions=new Set(tradeList.map(t=>t.entryFillTime));
 const funnel={evaluatedBars:opportunities.length,patternOpportunities:opportunities.filter(o=>o.pattern).length,qualifiedSetups:qualified.length,
  portfolioBlocked:qualified.filter(o=>o.occupied).length,cooldownBlocked:qualified.filter(o=>!o.occupied&&o.cooldown).length,
  engineSkippedBars:opportunities.filter(o=>!o.engineChecked).length,engineSkippedQualifiedSetups:qualified.filter(o=>!o.engineChecked).length,
  acceptedWhileFlat:qualified.filter(o=>o.engineChecked&&!o.occupied&&!o.cooldown&&o.actualPassed).length,filledEntries:filledSignals.size,uniqueFillTimes:filledDecisions.size,
  completedTrades:tradeList.length,qualifiedSignalsNotExecuted:qualified.filter(o=>!filledSignals.has(o.signalTime)).length,
  note:'Independent flat-state inventory covers every scored bar. Engine-skipped protective-exit bars are explicit. Qualified-but-unfilled also includes occupancy, cooldown and pending orders at the endpoint, not only entry rejection.'};
 if(funnel.completedTrades!==funnel.filledEntries)throw Error('Unexpected multiple fills per setup');
 if(tradeList.some(t=>t.entryFillTime<t.entrySignalTime+(1+stress.delayBars)*900))throw Error('Delayed-entry stress filled too early');
 const blockerCounts={};for(const o of opportunities)for(const key of o.blockers||[])blockerCounts[key]=(blockerCounts[key]||0)+1;
 const byRegime={},tradeAudit=tradeList.map(t=>{
  const signal=inventory.get(t.entrySignalTime);if(!signal)throw Error('Trade missing causal entry features');
  const group=byRegime[signal.features.regime]||(byRegime[signal.features.regime]={trades:0,net:0,gross:0,costs:0});
  group.trades++;group.net+=t.netPnl;group.gross+=t.grossPnl;group.costs+=t.feePaid+t.slippagePaid;
  return {...t,entryFeatures:signal.features,failedBreakout:rules.failedBreakout(t,signal,signals)};
 });
 for(const o of opportunities){const group=byRegime[o.features.regime]||(byRegime[o.features.regime]={trades:0,net:0,gross:0,costs:0});group.evaluatedBars=(group.evaluatedBars||0)+1;group.qualifiedSetups=(group.qualifiedSetups||0)+Number(o.qualified);}
 return {id:job.id,tactic:job.tactic,kind:job.kind,family:job.family,from,to,stress:stress.id,metrics,funnel,byRegime,
  opportunities:opportunities.filter(o=>o.pattern||o.qualified),tradeList:tradeAudit,executionBars:lower.length,executionHash:hash(lower),signalHash:hash(signals),
  blockerCounts,warning:'Regimes are assigned using closed context at entry. Outcome labels are retrospective descriptions, not entry inputs. No regime subgroup is selected for promotion.'};
}
function compareOutcomes(results){
 const median=values=>{const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);return sorted.length?sorted[Math.floor(sorted.length/2)]:null;};
 return results.map(result=>({id:result.id,block:result.block,stress:result.stress,
  groups:Object.fromEntries([['winning',t=>t.netPnl>0],['losing',t=>t.netPnl<=0]].map(([name,test])=>{const trades=result.tradeList.filter(test);return [name,{trades:trades.length,
   features:Object.fromEntries(['atrBps','extensionAtr','rangeAtr','volumeRatio','nearestResistanceAtr','prior20ReturnPct'].map(key=>[key,median(trades.map(t=>t.entryFeatures[key]))])),
   lostBreakoutWithinFourBars:trades.filter(t=>t.failedBreakout?.lostWithinFourClosedBars===true).length,
   completeFourBarWindows:trades.filter(t=>t.failedBreakout?.observedBars===4).length,
   censoredBreakoutWindows:trades.filter(t=>t.failedBreakout?.censored).length}];}))}));
}
function screenFailures(metrics,minimumTrades=30){
 const failures=[];
 if(!(metrics.trades>=minimumTrades))failures.push('insufficient_trades');
 if(!(Number.isFinite(metrics.net)&&metrics.net>0))failures.push('nonpositive_net');
 if(!metrics.profitFactorUnbounded&&!(Number.isFinite(metrics.profitFactor)&&metrics.profitFactor>=1.2))failures.push('low_profit_factor');
 if(!(Number.isFinite(metrics.drawdownPct)&&metrics.drawdownPct<=15))failures.push('drawdown_or_invalid');
 return failures;
}
async function historical(plan){
 const reportFile=path.join(DIR,'development-report.json');if(fs.existsSync(reportFile))return read(reportFile);
 if(fs.existsSync(path.join(DIR,'development.started.json')))throw Error('Interrupted historical attempt requires audit; no automatic repeat');
 once(path.join(DIR,'development.started.json'),{at:new Date().toISOString(),planHash:hash(plan)});
 const input=read(path.join(BASE,'btc-fixed-history-v1/4h/input.json'));if(hash(input)!==plan.inputHash)throw Error('Frozen spot input changed');
 const results=[],oldFile=path.join(BASE,'btc-exit-lab-v1/report.json');if(digest(fs.readFileSync(oldFile))!==plan.controlReferenceHash)throw Error('Frozen control report changed');const old=read(oldFile);
 for(const stress of plan.stresses)for(const block of plan.blocks)for(const job of plan.jobs){
  verify(plan);
  status('historical',{job:job.id,block:block.name,stress:stress.id,done:results.length,total:24});
  const result={...runBlock(job,plan,input.execution,block.from,block.to,stress),block:block.name};
  if(job.kind==='control'&&stress.id==='base'){
   const reference=old.results.find(r=>r.id===job.reference)?.[block.name];
   if(!reference||reference.trades!==result.metrics.trades||Math.abs(reference.total.net-result.metrics.net)>.001)throw Error('Paired control does not reproduce frozen original');
  }
  once(path.join(DIR,`${job.id}-${block.name}-${stress.id}.json`),result);results.push(result);
 }
 verify(plan);const summary=results.map(({id,tactic,block,stress,metrics,funnel,byRegime})=>({id,tactic,block,stress,metrics,funnel,byRegime}));
 const screened=plan.jobs.filter(job=>job.kind!=='control').filter(job=>results.filter(r=>r.id===job.id).every(r=>!screenFailures(r.metrics,plan.minScreenTradesPerBlock).length));
 const uniqueBaseSignals=new Set(results.filter(r=>r.stress==='base').flatMap(r=>r.opportunities.filter(o=>o.qualified).map(o=>o.decisionTime)));
 const report={at:new Date().toISOString(),planHash:hash(plan),paperOnly:true,validation:'REUSED_DEVELOPMENT_ONLY',summary,screenedHypotheses:screened.map(j=>j.id),screenFailures:summary.map(r=>({id:r.id,block:r.block,stress:r.stress,failures:screenFailures(r.metrics,plan.minScreenTradesPerBlock)})),uniqueBaseDecisionTimes:uniqueBaseSignals.size,
  outcomeComparisons:compareOutcomes(results),note:'Passing this exploratory screen is not independent validation. Existing reserved stages remain untouched. Stress cells are not extra independent candidates.'};
 once(reportFile,report);return report;
}
async function forwardTick(plan){
 verify(plan);
 const now=Math.floor(Date.now()/900000)*900,to=Math.min(now,plan.forwardEnd);
 if(to<=plan.forwardStart)return {waiting:true};
 const ledger=path.join(DIR,'forward-ledger.jsonl'),previous=lastRecord(ledger);if(previous?.to===to)return {alreadyObserved:true};
 const marker=path.join(DIR,`forward-${to}.started.json`);if(fs.existsSync(marker))throw Error('Unfinished forward interval needs explicit audit');
 const p=require(path.join(DIR,'engine/core/research/btcProtocol'));
 let execution;
 try{execution=await require('../cli/research_btc_protocol').download('5',plan.forwardStart-p.POLICY.warmupSeconds,to);}
 catch(error){error.retryable=true;throw error;}
 once(marker,{at:new Date().toISOString(),to,planHash:hash(plan)});
 const rows=plan.jobs.map(job=>runBlock(job,plan,execution,plan.forwardStart,to,plan.stresses[0]));
 const uniqueEntries=new Set(rows.flatMap(r=>r.tradeList.map(t=>t.entryFillTime)));
 const details={at:new Date().toISOString(),from:plan.forwardStart,to,rows,paperOnly:true};
 const executionQuality=await executionQualitySnapshot(plan,rows);
 const detailText=JSON.stringify(details);fs.writeFileSync(path.join(DIR,'forward-latest.tmp'),detailText);fs.renameSync(path.join(DIR,'forward-latest.tmp'),path.join(DIR,'forward-latest.json'));
 const compactRows=rows.map(({id,tactic,metrics,funnel,byRegime,blockerCounts})=>({id,tactic,metrics,funnel,byRegime,blockerCounts}));
 const output={at:details.at,from:plan.forwardStart,to,rows:compactRows,detailHash:digest(detailText),executionQuality,paperOnly:true,uniqueEntryTimes:uniqueEntries.size,
  warning:'Unvalidated forward simulation. Variants can share entries. Cumulative marks/forced window-end closes are not actual exchange fills or independent trials.'};
 fs.appendFileSync(ledger,JSON.stringify(output)+'\n');return output;
}
async function executionQualitySnapshot(plan,rows=[]){
 try{
  const quality=require('./btc_spot_execution_quality'),audit=await quality.readSpotExecutionAudit({costHurdleBps:plan.executionQuality.costHurdleBps});
  const publication=await quality.readSpotPublicationAvailability({assessment:audit.assessment});
  const opportunities=[...new Map(rows.flatMap(r=>r.opportunities.filter(o=>o.qualified).map(o=>[o.decisionTime,{opportunityId:'BTCUSDT:'+o.decisionTime,decisionTimeMs:o.decisionTime*1000}]))).values()];
  const joined=quality.joinSpotExecutionOpportunities({assessment:audit.assessment,opportunities,availabilityByMinuteMs:publication.availabilityByMinuteMs,...plan.executionQuality});
  const rejected={};for(const j of joined)if(!j.accepted)rejected[j.rejectionReason]=(rejected[j.rejectionReason]||0)+1;
  return {at:new Date().toISOString(),ok:true,market:audit.market,summary:audit.summary,publication:publication.summary,
   joins:{uniqueQualifiedDecisionTimes:joined.length,accepted:joined.filter(j=>j.accepted).length,rejected,samples:joined.slice(-10).map(({minutes,...j})=>({...j,minuteTimes:minutes.map(m=>m.minute)}))},
   note:'Flow is diagnostic only, not an entry filter or evidence of fills. No present-day flow is attached to historical 2025 trades; unknown publication evidence is rejected.'};
 }catch(error){return {at:new Date().toISOString(),ok:false,error:error.message,note:'Missing execution-quality evidence is not replaced or used to improve reported strategy results.'};}
}
function ensureSpotCollector(plan){
 const deadline=new Date(Math.min(Date.now()+7*86400000,plan.forwardEnd*1000)).toISOString();
 const child=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(ROOT,'scripts/start-btc-spot-flow.ps1'),'-EndsAt',deadline],{cwd:ROOT,encoding:'utf8',windowsHide:true,timeout:30000});
 if(child.error||child.status!==0)throw child.error||Error('Public spot collector launcher failed: '+String(child.stderr).slice(0,500));
 if(child.stdout)process.stdout.write(child.stdout);
}
async function main(watch=process.argv.includes('--watch')){
 const plan=prepare();verify(plan);
 const lock=path.join(DIR,'worker.lock');
 try{once(lock,{pid:process.pid,at:new Date().toISOString(),planHash:hash(plan)});}
 catch(error){if(error.code==='EEXIST')error.code='RESEARCH_WORKER_BUSY';throw error;}
 try{
 const baseline=path.join(DIR,'spot-execution-quality-baseline.json');if(!fs.existsSync(baseline)){status('execution-quality');once(baseline,await executionQualitySnapshot(plan));}
 const development=await historical(plan);
 if(!watch){status('historical-complete',{next:'Explicit --watch uses only the frozen future observation interval.'});return;}
 if(!development.screenedHypotheses.length){status('complete',{forwardSkipped:true,review:'NO_QUALIFYING_EXPLORATORY_HYPOTHESES',message:'Keep controls and data collection; do not spend another fourteen days monitoring newly rejected entry hypotheses.'});return;}
 let stopping=false;process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
 while(!stopping){
  let result;
  try{if(Date.now()/1000<plan.forwardEnd)ensureSpotCollector(plan);result=await forwardTick(plan);}
  catch(error){if(!error.retryable)throw error;if(Date.now()/1000>=plan.forwardEnd){status('complete',{review:'REVIEW_REQUIRED_INCOMPLETE_FINAL_DOWNLOAD',error:error.message,forwardEnd:plan.forwardEnd});return;}status('forward-observation',{forwardStart:plan.forwardStart,forwardEnd:plan.forwardEnd,unvalidated:true,retrying:true,error:error.message});for(let i=0;i<900&&!stopping&&Date.now()/1000<plan.forwardEnd;i++)await new Promise(resolve=>setTimeout(resolve,1000));continue;}
  if(Date.now()/1000>=plan.forwardEnd){status('complete',{review:'REVIEW_REQUIRED_NOT_PROMOTION',uniqueEntryTimes:result.uniqueEntryTimes??lastRecord(path.join(DIR,'forward-ledger.jsonl'))?.uniqueEntryTimes??0,minimumReviewEntries:plan.reviewMinUniqueEntries});return;}
  status('forward-observation',{forwardStart:plan.forwardStart,forwardEnd:plan.forwardEnd,unvalidated:true,development:read(path.join(DIR,'development-report.json')).screenedHypotheses,nextCheckSeconds:900});
  for(let i=0;i<900&&!stopping;i++)await new Promise(resolve=>setTimeout(resolve,1000));
 }
 }finally{fs.unlinkSync(lock);}
}
if(require.main===module){
 if(process.argv.slice(2).some(arg=>arg!=='--watch')){console.error('Usage: node scripts/btc15m_entry_lab.js [--watch]');process.exitCode=1;}
 else main().catch(e=>{if(e.code!=='RESEARCH_WORKER_BUSY'&&fs.existsSync(DIR))status('failed',{error:e.message});console.error(e.stack);process.exitCode=1;});
}
module.exports={prepare,verify,runBlock,summarize,screenFailures,compareOutcomes,historical,forwardTick,executionQualitySnapshot,main,DIR};
