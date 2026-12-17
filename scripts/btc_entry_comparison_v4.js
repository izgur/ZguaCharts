const fs=require('fs'),path=require('path'),crypto=require('crypto');
const rules=require('./btc_entry_hypotheses_v4'),{features}=require('./btc15m_entry_rules'),{audit}=require('./btc_entry_economics');
const ROOT=path.resolve(__dirname,'..'),BASE=path.join(ROOT,'reports/research-campaigns'),DIR=path.join(BASE,'btc-entry-comparison-v4');
const SETTINGS={'15m':900,'1h':3600,'4h':14400};
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f)),once=(f,x)=>fs.writeFileSync(f,JSON.stringify(x,null,2),{flag:'wx'});
function tree(dir){const rows=[];function walk(d){for(const name of fs.readdirSync(d).sort()){const f=path.join(d,name);if(fs.statSync(f).isDirectory())walk(f);else rows.push([path.relative(dir,f),crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]);}}walk(dir);return hash(rows);}
function sourceHash(){return hash(['btc_entry_comparison_v4.js','btc_entry_hypotheses_v4.js','btc15m_entry_rules.js','btc_entry_economics.js'].map(f=>[f,fs.readFileSync(path.join(__dirname,f),'utf8') ]));}
function state(phase,extra={}){fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase,paperOnly:true,symbol:'BTCUSDT',...extra},null,2));}
function screen(m,minTrades){const reasons=[];if(m.trades<minTrades)reasons.push('insufficient_trades');if(!(m.net>0))reasons.push('nonpositive_net');if(!(m.profitFactor>=1.2||m.unboundedProfitFactor))reasons.push('low_profit_factor');if(!(m.drawdownPct<=15))reasons.push('drawdown');return reasons;}
function metrics(r,from,seconds,delay){
 const economics=audit(r.tradeList),trades=r.tradeList;
 for(const t of trades)if(![t.entrySignalTime,t.entryFillTime,t.exitFillTime].every(Number.isSafeInteger)||t.entrySignalTime<from||t.entryFillTime<t.entrySignalTime+(1+delay)*seconds||t.exitFillTime<t.entryFillTime)throw Error('Invalid trade chronology');
 if(Math.abs(10000+economics.net-r.equityCurve.at(-1).equity)>.05)throw Error('Cash reconciliation failed');
 let peak=10000,drawdownPct=0;
 for(const row of [...r.equityCurve,...r.researchRiskCurve].filter(x=>x.time>=from).sort((a,b)=>a.time-b.time)){
  if(!Number.isFinite(row.equity)||row.equity<=0)throw Error('Invalid equity');peak=Math.max(peak,row.equity);drawdownPct=Math.max(drawdownPct,100*(peak-row.equity)/peak);
 }
 const wins=trades.reduce((s,t)=>s+Math.max(t.netPnl,0),0),losses=trades.reduce((s,t)=>s+Math.max(-t.netPnl,0),0);
 return {...economics,returnPct:economics.net/100,drawdownPct,profitFactor:losses?wins/losses:null,unboundedProfitFactor:wins>0&&!losses,
  netWithoutTopFiveWins:economics.net-trades.map(t=>Math.max(t.netPnl,0)).sort((a,b)=>b-a).slice(0,5).reduce((s,n)=>s+n,0),forcedEndpointTrades:trades.filter(t=>/end of data/i.test(t.exitReason)).length};
}
function prepare(){
 const file=path.join(DIR,'plan.json');if(fs.existsSync(file))return read(file);
 if(fs.existsSync(DIR))throw Error('Unplanned V4 directory exists; audit before retry');
 const old=read(path.join(BASE,'btc-exit-lab-v1/plan.json'));
 // Verify all source snapshots before creating a new experiment.
 for(const tf of Object.keys(SETTINGS)){
  const engine=path.join(BASE,'btc-exit-lab-v1',tf,'engine'),previous=process.cwd();
  try{process.chdir(engine);if(require(path.join(engine,'cli/research_btc_protocol')).codeHash()!==old.engineHashes[tf])throw Error('Source engine receipt changed: '+tf);}finally{process.chdir(previous);}
 }
 fs.mkdirSync(DIR);const jobs=[],engines={};
 for(const [tf,seconds]of Object.entries(SETTINGS)){
  const engine=path.join(DIR,tf,'engine');fs.mkdirSync(path.dirname(engine),{recursive:true});fs.cpSync(path.join(BASE,'btc-exit-lab-v1',tf,'engine'),engine,{recursive:true});engines[tf]=tree(engine);
  const p=require(path.join(engine,'core/research/btcProtocol'));
  const candidate=p.candidates().find(c=>c.strategy.includes(tf==='4h'?'TrendPullback':'SqueezeExpansion')&&c.atrMultiplier===3&&c.params.setupProfile==='selective'&&(tf==='15m'||c.params.exitPolicy==='baseline')&&(tf==='15m'||c.params.setupWindow===(tf==='1h'?8:2)));
  if(!candidate)throw Error('Paired frozen control missing: '+tf);
  for(const kind of ['control','volume-continuation','failed-breakdown-reclaim'])jobs.push({id:tf+'-'+kind,timeframe:tf,seconds,kind,candidate,tactic:`Btc${tf}${kind==='control'?(tf==='4h'?'TrendControl':'SqueezeControl'):kind==='volume-continuation'?'VolumeContinuation':'FailedBreakdownReclaim'}V4`});
 }
 const end=Date.UTC(2025,9,6)/1000;
 const plan={at:new Date().toISOString(),version:4,symbol:'BTCUSDT',source:'bybit_spot',paperOnly:true,jobs,engineHashes:engines,sourceHash:sourceHash(),inputHash:old.inputs['4h'],
  blocks:[{name:'first',from:end-180*86400,to:end-60*86400},{name:'later',from:end-60*86400,to:end}],
  stresses:[{id:'base',cost:1,delay:0},{id:'double-cost',cost:2,delay:0},{id:'one-signal-bar-delay',cost:1,delay:1}],
  feePct:.1,slippagePct:.02,riskPct:.0025,minimumTrades:{'15m':30,'1h':20,'4h':10},
  thresholds:{continuationVolumeRatio:2,reclaimVolumeRatio:1.5,continuationCloseLocation:.8,reclaimCloseLocation:.75,maxSweepAtr:1},
  protocol:'Exactly two new hypotheses and one paired control per timeframe; 54 evaluations, not 54 independently invented tactics. Same exit/risk within each timeframe. No per-timeframe tuning.',
  context:{'15m':'last completed 1h','1h':'last completed 4h','4h':'last completed 1d'},
  evidence:'Both 120/60-day blocks are reused development, not independent validation. 1h/4h cells are predeclared transfer diagnostics; failures do not establish universal unprofitability.',
  advancement:'A hypothesis must pass every block and stress for its timeframe. Passing earns a proposed fresh-data protocol review only, never live orders, candidate promotion, or opening a reserved holdout.'};
 once(file,plan);once(path.join(DIR,'plan.receipt.json'),{hash:hash(plan)});return plan;
}
function verify(plan){if(hash(plan)!==read(path.join(DIR,'plan.receipt.json')).hash||plan.sourceHash!==sourceHash())throw Error('Frozen V4 plan or runner changed');for(const tf of Object.keys(SETTINGS))if(tree(path.join(DIR,tf,'engine'))!==plan.engineHashes[tf])throw Error('Frozen V4 engine changed');}
function evaluate(job,block,stress,plan,input,engineOverride){
 const engine=engineOverride||path.join(DIR,job.timeframe,'engine'),p=require(path.join(engine,'core/research/btcProtocol')),bt=require(path.join(engine,'core/backtest')),tactics=require(path.join(engine,'core/strategies/btc15m'));
 const lower=input.filter(b=>b.time>=block.from-p.POLICY.warmupSeconds&&b.time<block.to);p.validateBars(lower,300,block.from-p.POLICY.warmupSeconds,block.to);
 const signals=p.aggregate(lower,job.seconds),frameCache=new Map(),checks=new Map();let normalized;
 const customEntry=(frame,i,s,params)=>{normalized=params;const d=job.kind==='control'?tactics.entry(frame,i,s,params):rules.decision(job.kind,frame,i,s,params);if(frame[i].time>=block.from)checks.set(frame[i].time,{occupied:!!(s.position||s.pendingEntry),cooldown:s.cooldown>0,accepted:d.passed});return d;};
 const options={source:'bybit_spot',symbol:'BTCUSDT',strategy:job.candidate.strategy,interval:job.timeframe,executionInterval:'5m',candles:signals,executionCandles:lower,tradeStartTime:block.from,frameCache,customEntry,
  params:{...job.candidate.params,strictResearch:true,shortMode:false,reversionDirection:'long',accountEquity:10000,riskPct:plan.riskPct,maxPositionPct:100,maxNotional:10000,fillModel:'next-open',feePct:plan.feePct*stress.cost,slippagePct:plan.slippagePct*stress.cost,entryDelayBars:stress.delay}};
 const result=bt.runBacktestOnCandles(options),frame=frameCache.values().next().value;if(!frame||!normalized)throw Error('No enriched feature frame');
 if(job.kind==='control'&&stress.id==='base'){
  const direct=bt.runBacktestOnCandles({...options,customEntry:undefined,frameCache:new Map()});
  if(hash(direct.tradeList)!==hash(result.tradeList))throw Error('Custom-entry control differs from direct frozen engine');
 }
 const inventory=[];
 for(let i=0;i<frame.length;i++){
  const b=frame[i];if(b.time<block.from||b.time>=block.to)continue;
  const d=job.kind==='control'?tactics.entry(frame,i,{cooldown:0},normalized):rules.decision(job.kind,frame,i,{cooldown:0},normalized),actual=checks.get(b.time);
  const pattern=job.kind==='control'?(d.passed|| (job.timeframe==='4h'?b.close>b.ema20:b.close>b.priorHigh20)):d.pattern;
  inventory.push({signalTime:b.time,decisionTime:b.time+job.seconds,qualified:d.passed,pattern:!!pattern,blockers:d.blockers||[],features:d.features||features(frame,i,b.priorHigh20),engineChecked:!!actual,...actual});
 }
 if(inventory.length!==(block.to-block.from)/job.seconds)throw Error('Incomplete opportunity inventory');
 const byTime=new Map(inventory.map(o=>[o.signalTime,o])),filled=new Set(result.tradeList.map(t=>t.entrySignalTime));
 result.tradeList=result.tradeList.map(t=>{if(!byTime.has(t.entrySignalTime))throw Error('Missing causal signal features');return {...t,entryFeatures:byTime.get(t.entrySignalTime).features};});
 const m=metrics(result,block.from,job.seconds,stress.delay),q=inventory.filter(o=>o.qualified),blockers={};for(const o of inventory)for(const k of o.blockers)blockers[k]=(blockers[k]||0)+1;
 return {id:job.id,tactic:job.tactic,timeframe:job.timeframe,kind:job.kind,block:block.name,stress:stress.id,from:block.from,to:block.to,
  metrics:m,screenFailures:screen(m,plan.minimumTrades[job.timeframe]),executionHash:hash(lower),executionBars:lower.length,
  funnel:{evaluatedBars:inventory.length,patterns:inventory.filter(o=>o.pattern).length,qualified:q.length,occupied:q.filter(o=>o.occupied).length,cooldown:q.filter(o=>!o.occupied&&o.cooldown).length,engineSkipped:inventory.filter(o=>!o.engineChecked).length,accepted:q.filter(o=>o.accepted).length,filledEntries:filled.size,completedTrades:result.tradeList.length},
  blockerCounts:blockers,opportunities:inventory.filter(o=>o.pattern||o.qualified),tradeList:result.tradeList};
}
function main(){
 const plan=prepare();verify(plan);if(fs.existsSync(path.join(DIR,'report.json'))){console.log('V4 completed report preserved');return;}
 const marker=path.join(DIR,'started.json');once(marker,{at:new Date().toISOString(),planHash:hash(plan),pid:process.pid});
 const input=read(path.join(BASE,'btc-fixed-history-v1/4h/input.json'));if(hash(input)!==plan.inputHash)throw Error('Execution input hash mismatch');
 const results=[];
 for(const job of plan.jobs)for(const block of plan.blocks)for(const stress of plan.stresses){
  verify(plan);state('historical',{done:results.length,total:54,job:job.id,block:block.name,stress:stress.id});
  const r=evaluate(job,block,stress,plan,input.execution);once(path.join(DIR,`${job.id}-${block.name}-${stress.id}.json`),r);results.push(r);
 }
 verify(plan);
 const summary=results.map(({opportunities,tradeList,...r})=>r),qualified=plan.jobs.filter(j=>j.kind!=='control'&&results.filter(r=>r.id===j.id).every(r=>!r.screenFailures.length)).map(j=>j.id);
 const uniqueDecisions=Object.fromEntries(Object.keys(SETTINGS).map(tf=>[tf,new Set(results.filter(r=>r.timeframe===tf&&r.stress==='base').flatMap(r=>r.opportunities.filter(o=>o.qualified).map(o=>o.decisionTime))).size]));
 const report={at:new Date().toISOString(),planHash:hash(plan),paperOnly:true,validation:'REUSED_DEVELOPMENT_ONLY',summary,qualified,uniqueDecisions,reservedHoldoutConsumed:false,
  review:qualified.length?'FRESH_DATA_PROTOCOL_REVIEW_REQUIRED':'NO_QUALIFYING_HYPOTHESES',note:'Do not repeatedly tune on these blocks. No automatic promotion, live trading or holdout access.'};
 once(path.join(DIR,'report.json'),report);state('complete',{done:54,total:54,qualified,review:report.review});console.log(JSON.stringify({directory:DIR,qualified,base:summary.filter(r=>r.stress==='base').map(r=>({id:r.id,block:r.block,trades:r.metrics.trades,returnPct:r.metrics.returnPct,failures:r.screenFailures}))}));
}
if(require.main===module){try{if(process.argv.length>2)throw Error('V4 takes no options or reserved-stage commands');main();}catch(error){if(fs.existsSync(DIR)&&!fs.existsSync(path.join(DIR,'report.json')))state('failed',{error:error.message});console.error(error.stack);process.exitCode=1;}}
module.exports={prepare,verify,evaluate,metrics,screen,main,DIR};
