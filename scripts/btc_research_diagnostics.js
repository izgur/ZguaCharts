const fs=require('fs'),path=require('path'),crypto=require('crypto'),readline=require('readline');
const {spawnSync}=require('child_process');
const {lastRecord}=require('./research_observer_guard');
const {recordGates}=require('./btc15m_setup_audit');
const ROOT=path.resolve(__dirname,'..'),BASE=path.join(ROOT,'reports/research-campaigns');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const experiments=[['15m','btc15m-priceaction-v2'],['1h','btc-1h-priceaction-v1'],['4h','btc-4h-priceaction-v1'],['1h','btc-1h-priceaction-v2'],['4h','btc-4h-priceaction-v2']];

function tradesSummary(trades){
 const total={trades:trades.length,gross:0,costs:0,net:0,costFlippedWinners:0,byExit:{}};
 for(const t of trades){
  const costs=t.feePaid+t.slippagePaid;
  if(![costs,t.grossPnl,t.netPnl].every(Number.isFinite)||Math.abs(t.grossPnl-costs-t.netPnl)>.02)throw Error('Trade accounting mismatch');
  if(t.entryFillTime<=t.entrySignalTime||t.exitFillTime<t.entryFillTime)throw Error('Trade chronology mismatch');
  const group=total.byExit[t.exitReason]||(total.byExit[t.exitReason]={trades:0,gross:0,costs:0,net:0});
  for(const item of [total,group]){item.gross+=t.grossPnl;item.costs+=costs;item.net+=t.netPnl;}
  group.trades++;total.costFlippedWinners+=Number(t.grossPnl>0&&t.netPnl<=0);
 }
 total.diagnosis=!trades.length?'NO_COMPLETED_TRADES':total.gross<=0?'NEGATIVE_GROSS_ENTRY_EXIT_EDGE':total.net<=0?'COSTS_ERASE_GROSS_EDGE':'POSITIVE_SMALL_SAMPLE_NOT_VALIDATED';
 return total;
}

function observerAudit(timeframe,name){
 const dir=path.join(BASE,name),state=read(path.join(dir,'research-observer.json'));
 const stateReceipt=read(path.join(dir,'research-observer.receipt.json'));
 if(hash(state)!==stateReceipt.hash)throw Error(name+': observer receipt changed');
 const latest=lastRecord(path.join(dir,'research-observer-ledger.jsonl'));
 const dev=read(path.join(dir,'development.json'));
 if(hash(dev)!==read(path.join(dir,'development.receipt.json')).hash)throw Error(name+': development receipt changed');
 const rows=(latest?.rows||[]).map(r=>({id:r.id,strategy:r.strategy,trades:r.metrics.trades,netReturnPct:r.metrics.returnPct,
  profitFactor:r.metrics.profitFactor,exitReasons:r.metrics.exitReasons,
  blockers:Object.entries(r.metrics.blockers||{}).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1])}));
 const step=({ '15m':900,'1h':3600,'4h':14400 })[timeframe];
 return {timeframe,experiment:name,developmentStatus:dev.status,gate:dev.gate,forwardStart:state.start,to:latest?.to,
  freshnessMinutes:latest?(Date.now()/1000-latest.to)/60:null,stale:!latest||Date.now()/1000-latest.to>step+1800,
  missingLatestReceipt:!!latest&&!fs.existsSync(path.join(dir,`observer-${latest.to}.started.json`)),
  candidates:rows.length,tradedVariants:rows.filter(r=>r.trades>0).length,positiveVariants:rows.filter(r=>r.netReturnPct>0).length,rows,
  note:'Cumulative simulations, not new independent trials. Related variants can share trades; never sum their trade counts. Warmup counters are not scored setup rejections.'};
}

async function flowAudit(directory,category){
 const minutes=new Map(),conflicted=new Set();let malformed=0,excluded=0,duplicates=0,partial=0,conflicts=0,invalid=0,metadataEvents=0;
 const spreads=[];
 for(const name of fs.readdirSync(directory).filter(n=>category==='spot'?/^bybit-spot-\d{4}-\d{2}-\d{2}\.jsonl$/.test(n):/^bybit-linear-flow-\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort()){
  const file=path.join(directory,name),size=fs.statSync(file).size;if(!size)continue;
  const stream=readline.createInterface({input:fs.createReadStream(file,{start:0,end:size-1}),crlfDelay:Infinity});
  for await(const line of stream){
   if(!line.trim())continue;let row;try{row=JSON.parse(line);}catch{malformed++;continue;}
   if(row.symbol!=='BTCUSDT'){excluded++;continue;}
   if(row.type&&row.type!=='minute'){metadataEvents++;continue;}
   if(row.source!=='bybit'||row.category!==category||!Number.isInteger(row.minute)||row.minute%60000){invalid++;continue;}
   if(row.partial){partial++;continue;}
   if(!(Number(category==='spot'?row.close:row.lastPrice)>0)){invalid++;continue;}
   const fingerprint=crypto.createHash('sha256').update(line).digest('hex');
   if(minutes.has(row.minute)){duplicates++;if(minutes.get(row.minute).fingerprint!==fingerprint){conflicts++;conflicted.add(row.minute);}continue;}
   if(minutes.size>=200000)throw Error('Flow audit exceeded bounded minute budget');
   minutes.set(row.minute,{fingerprint,book:row.bookSamples>0});
   if(Number.isFinite(row.meanSpreadBps)&&row.meanSpreadBps>=0)spreads.push(row.meanSpreadBps);
  }
 }
 const times=[...minutes.keys()].sort((a,b)=>a-b),gaps=[];
 for(let i=1;i<times.length;i++)if(times[i]-times[i-1]>60000)gaps.push({from:times[i-1]+60000,to:times[i],minutes:(times[i]-times[i-1])/60000-1});
 spreads.sort((a,b)=>a-b);
 const expected=times.length?(times.at(-1)-times[0])/60000+1:0;
 return {category,minutes:times.length,first:times[0],last:times.at(-1),coveragePct:expected?100*times.length/expected:0,
  missingMinutes:expected-times.length,largestGaps:gaps.sort((a,b)=>b.minutes-a.minutes).slice(0,5),partial,malformed,invalid,metadataEvents,duplicates,conflicts,excludedOtherSymbols:excluded,
  unambiguousMinutes:times.length-conflicted.size,conflictedMinutes:conflicted.size,
  researchUsableMinutes:times.filter(t=>!conflicted.has(t)&&minutes.get(t).book).length,
  bookCoveragePct:times.length?100*[...minutes.values()].filter(r=>r.book).length/times.length:0,
  spreadMedianBps:spreads.length?spreads[Math.floor(spreads.length*.5)]:null,spreadP95Bps:spreads.length?spreads[Math.floor(spreads.length*.95)]:null,
  note:'Observed coverage is not execution-quality coverage. Conflicting repeated minutes are excluded from researchUsableMinutes, which also requires book samples. No gap filling; spot and linear remain separate. Stream bounded to file size at opening; metadata events and malformed tails are counted separately.'};
}

async function forwardReplay(output){
 const dir=path.join(BASE,'btc15m-priceaction-v2'),state=read(path.join(dir,'research-observer.json'));
 if(hash(state)!==read(path.join(dir,'research-observer.receipt.json')).hash)throw Error('Observer state changed');
 const latest=lastRecord(path.join(dir,'research-observer-ledger.jsonl')),to=latest.to;
 const p=require('../core/research/btcProtocol'),bt=require('../core/backtest'),tactics=require('../core/strategies/btc15m');
 // One shared public spot download for all frozen variants; no historical reserved evaluation.
 const execution=await require('../cli/research_btc_protocol').download('5',state.start-p.POLICY.warmupSeconds,to);
 const signals=p.aggregate(execution,900),results=[];
 for(const candidate of state.candidates){
  const counts={},examples={},gates={};let checked=0,passed=0;const original=tactics.entry;
  tactics.entry=(frame,i,portfolio,params)=>{
   const result=original(frame,i,portfolio,params);
   if(frame[i].time>=state.start){checked++;passed+=Number(result.passed);recordGates(gates,frame,i,params,result);for(const reason of result.blockers||[]){counts[reason]=(counts[reason]||0)+1;if((examples[reason]||=[]).length<2)examples[reason].push({time:frame[i].time,close:frame[i].close});}}
   return result;
  };
  let replay;
  try{replay=bt.runBacktestOnCandles({source:'bybit_spot',symbol:'BTCUSDT',strategy:candidate.strategy,interval:'15m',executionInterval:'5m',candles:signals,executionCandles:execution,regimeCandles:[],tradeStartTime:state.start,
   params:{...candidate.params,strictResearch:true,shortMode:false,reversionDirection:'long',accountEquity:10000,riskPct:p.POLICY.riskPct,maxPositionPct:100,maxNotional:10000,fillModel:'next-open',feePct:p.POLICY.feePct,slippagePct:p.POLICY.slippagePct,entryDelayBars:0}});}
  finally{tactics.entry=original;}
  const totals=tradesSummary(replay.tradeList),reference=latest.rows.find(r=>r.id===candidate.id);
  if(!reference||reference.metrics.trades!==totals.trades||Math.abs(reference.metrics.returnPct-totals.net/100)>.0001)throw Error('Forward replay does not reproduce frozen observer: '+candidate.id);
  results.push({id:candidate.id,checked,passed,blockers:counts,gates,examples,...totals,trades:replay.tradeList,
   note:'Entry counters represent actual engine calls, not all flat-state opportunities. End-of-window exits remain simulation artifacts, not actual exchange fills.'});
 }
 const report={at:new Date().toISOString(),symbol:'BTCUSDT',timeframe:'15m',paperOnly:true,from:state.start,to,executionBars:execution.length,executionHash:hash(execution),results,
  warning:'Observed forward data is now inspected development evidence, not a new holdout. No threshold search, candidate mutation, or promotion.'};
 fs.writeFileSync(output,JSON.stringify(report,null,2),{flag:'wx'});return report;
}

async function main(output=process.argv[2]){
 const dir=path.resolve(output||path.join(BASE,'btc-diagnostics-20261029'));
 if(!dir.startsWith(BASE+path.sep))throw Error('Output must be a new research-campaign directory');
 fs.mkdirSync(dir,{recursive:true});const lock=path.join(dir,'audit.started.json');
 fs.writeFileSync(lock,JSON.stringify({at:new Date().toISOString(),pid:process.pid,paperOnly:true}),{flag:'wx'});
 const report={at:new Date().toISOString(),symbol:'BTCUSDT',paperOnly:true,scope:'Read-only diagnosis of existing experiments. No reserved validation/holdout, new strategy search, orders or candidate resets.',jobs:[],failures:[]};
 const status=(phase,extra={})=>fs.writeFileSync(path.join(dir,'status.json'),JSON.stringify({at:new Date().toISOString(),phase,paperOnly:true,...extra},null,2));
 async function job(name,fn){const start=Date.now();status('running',{job:name});try{const result=await fn();report.jobs.push({name,ok:true,seconds:(Date.now()-start)/1000,result});}catch(e){report.failures.push({name,error:e.message});report.jobs.push({name,ok:false,seconds:(Date.now()-start)/1000});}fs.writeFileSync(path.join(dir,'progress.json'),JSON.stringify(report,null,2));}
 await job('five-observer-receipts-and-activity',()=>experiments.map(([tf,name])=>observerAudit(tf,name)));
 await job('spot-flow-coverage-spreads',()=>flowAudit(path.join(ROOT,'reports/market-flow-spot'),'spot'));
 await job('linear-flow-coverage-spreads',()=>flowAudit(path.join(ROOT,'reports/market-flow'),'linear'));
 await job('completed-exit-and-confirmation-evidence',()=>{
  const exits=read(path.join(BASE,'btc-exit-lab-v1/report.json')),entries=read(path.join(BASE,'btc15m-entry-confirmation-v1/summary.json'));
  return {exitEvaluations:exits.results.map(r=>({id:r.id,timeframe:r.timeframe,mode:r.mode,first:r.first,later:r.later})),confirmationQualified:entries.qualified,
   confirmation:entries.results.map(r=>({id:r.id,mode:r.mode,blocks:r.blocks})),decision:'Do not rerun completed grids or loosen gates based on the same reused blocks.'};
 });
 await job('15m-forward-entry-rejections-and-losses',async()=>{const replay=await forwardReplay(path.join(dir,'15m-forward-audit.json'));return replay.results.map(({id,checked,passed,blockers,diagnosis,net,costs,gross,trades})=>({id,checked,passed,blockers,diagnosis,net,costs,gross,completedTrades:trades.length}));});
 for(const tf of ['1h','4h'])await job(tf+'-v2-development-gates-and-exits',()=>{
  const file=path.join(dir,tf+'-development-audit.json');
  const child=spawnSync(process.execPath,[path.join(ROOT,'scripts/audit_btc_tactics.js'),tf,path.join(BASE,`btc-${tf}-priceaction-v2`),file],{cwd:ROOT,stdio:'inherit',timeout:1800000,windowsHide:true});
  if(child.error||child.status!==0)throw child.error||Error('Development audit exited '+child.status);
  const result=read(file);return {file,rows:result.rows.map(r=>({strategy:r.candidate.strategy,evaluated:r.evaluated,passed:r.passed,total:r.total,families:r.families,exits:r.exits}))};
 });
 report.finishedAt=new Date().toISOString();report.nextSteps=['Keep collecting spot and linear separately; partial/gap observations excluded.','Use loss attribution to distinguish negative gross edge from cost erosion before another small preregistered entry experiment.','No broad indicator grid, no relaxed validation gates, no automatic promotion.'];
 fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2),{flag:'wx'});
 status(report.failures.length?'completed-with-failures':'complete',{jobs:report.jobs.length,failures:report.failures});
 console.log(JSON.stringify({dir,complete:true,failures:report.failures}));
 if(report.failures.length)process.exitCode=1;
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={tradesSummary,observerAudit,flowAudit,forwardReplay,main};
