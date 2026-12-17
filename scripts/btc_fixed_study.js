const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const ROOT=path.resolve(__dirname,'..');
const STUDY=path.join(ROOT,'reports/research-campaigns/btc-fixed-history-v1');
const FROM=Date.UTC(2022,0,1)/1000;
const DAY=86400;
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const runnerHash=()=>crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex');
function writeOnce(file,value){fs.writeFileSync(file,JSON.stringify(value,null,2),{flag:'wx'});}
function windows(from,to){const result=[];for(let start=from;start<to;start+=90*DAY)result.push({from:start,to:Math.min(to,start+90*DAY)});return result;}
function status(body){fs.writeFileSync(path.join(STUDY,'status.json'),JSON.stringify({at:new Date().toISOString(),paperOnly:true,...body},null,2));}
function build(timeframe){
  const parent=path.join(ROOT,`reports/research-campaigns/btc-${timeframe}-priceaction-v2`),engine=path.join(STUDY,timeframe,'engine');
  if(fs.existsSync(engine))return engine;
  fs.mkdirSync(path.dirname(engine),{recursive:true});fs.cpSync(path.join(parent,'engine'),engine,{recursive:true});
  const file=path.join(engine,'core/strategies/btc15m.js');
  fs.copyFileSync(file,path.join(engine,'core/strategies/btc-revised.js'));
  fs.copyFileSync(path.join(ROOT,'scripts/btc_fixed_baselines.js'),path.join(engine,'core/strategies/btcFixedBaselines.js'));
  fs.writeFileSync(file,`module.exports=require('./btcFixedBaselines').create(require('./btc-revised'),'${timeframe}');\n`);
  return engine;
}
function interfaces(timeframe){const engine=path.join(STUDY,timeframe,'engine');return {engine,cli:require(path.join(engine,'cli/research_btc_protocol')),p:require(path.join(engine,'core/research/btcProtocol'))};}
function verifyInput(dir){
  const input=JSON.parse(fs.readFileSync(path.join(dir,'input.json'))),receipt=JSON.parse(fs.readFileSync(path.join(dir,'input.receipt.json')));
  if(hash(input)!==receipt.hash)throw new Error('Input snapshot hash changed.');
  return input;
}
async function prepare(){
  fs.mkdirSync(STUDY,{recursive:true});
  const planFile=path.join(STUDY,'plan.json');
  if(!fs.existsSync(planFile)){
    const jobs=['1h','4h'].map(tf=>{build(tf);const {engine,cli,p}=interfaces(tf),old=process.cwd();process.chdir(engine);let codeHash;try{codeHash=cli.codeHash();}finally{process.chdir(old);}
      return {timeframe:tf,codeHash,candidates:p.candidates()};});
    writeOnce(planFile,{createdAt:new Date().toISOString(),runnerHash:runnerHash(),symbol:'BTCUSDT',source:'bybit_spot',from:FROM,
      cutoff:'Original development end; no validation/holdout bars are scored',jobs,
      evaluation:'Fixed configurations in consecutive UTC 90-day windows, including final partial window; no per-window winner selection.',
      cost:{feePct:.1,slippagePct:.02,riskPct:.0025},paperOnly:true,
      evidence:'Exploratory reuse of earlier and existing history, not new independent validation. Includes all V2 configurations and two simple baselines per timeframe.'});
  }
  if(JSON.parse(fs.readFileSync(planFile)).runnerHash!==runnerHash())throw new Error('Study runner changed; new experiment required.');
  const parent=path.join(ROOT,'reports/research-campaigns/btc-4h-priceaction-v2');
  const baseCli=require(path.join(parent,'engine/cli/research_btc_protocol')),old=process.cwd();process.chdir(path.join(parent,'engine'));
  let previous;try{previous=baseCli.loadDataset(parent);}finally{process.chdir(old);}
  const to=previous.manifest.windows.validationStart,from=FROM-600*14400;
  const historyFile=path.join(STUDY,'execution.json');let execution;
  if(fs.existsSync(historyFile)){
    execution=JSON.parse(fs.readFileSync(historyFile));if(hash(execution)!==JSON.parse(fs.readFileSync(path.join(STUDY,'execution.receipt.json'))).hash)throw new Error('Shared execution receipt mismatch.');
  }else{
    status({ok:true,phase:'downloading-extra-spot-history',from,to:previous.manifest.from});
    const extra=await baseCli.download('5',from,previous.manifest.from);
    execution=[...extra,...previous.execution.filter(b=>b.time<to)];
    const {p}=interfaces('4h');p.validateBars(execution,300,from,to);
    writeOnce(historyFile,execution);writeOnce(path.join(STUDY,'execution.receipt.json'),{hash:hash(execution),from,to,bars:execution.length});
  }
  for(const tf of ['1h','4h']){
    const dir=path.join(STUDY,tf);if(fs.existsSync(path.join(dir,'input.json'))){verifyInput(dir);continue;}
    const {p,cli}=interfaces(tf),start=FROM-p.POLICY.warmupSeconds;
    status({ok:true,phase:'verifying-native-candles',timeframe:tf});
    const lower=execution.filter(b=>b.time>=start),signals=p.aggregate(lower,p.POLICY.signalSeconds);
    p.validateBars(lower,300,start,to);
    const venue=await cli.download(String(p.POLICY.signalSeconds/60),start,to);p.validateBars(venue,p.POLICY.signalSeconds,start,to);
    signals.forEach((b,i)=>{if(['open','high','low','close'].some(k=>Math.abs(b[k]-venue[i][k])>Math.max(1e-8,Math.abs(b[k])*1e-8)))throw new Error('Native OHLC disagreement.');});
    const input={from:FROM,to,execution:lower,signals,provenance:{symbol:'BTCUSDT',source:'bybit_spot',parent:hash(previous.manifest),venueHash:hash(venue),missing:0},paperOnly:true};
    writeOnce(path.join(dir,'input.json'),input);writeOnce(path.join(dir,'input.receipt.json'),{hash:hash(input)});
  }
}
function load(timeframe){
  const dir=path.join(STUDY,timeframe),{engine,p,cli}=interfaces(timeframe),plan=JSON.parse(fs.readFileSync(path.join(STUDY,'plan.json'))),job=plan.jobs.find(j=>j.timeframe===timeframe);
  if(plan.runnerHash!==runnerHash())throw new Error('Study runner changed.');
  const old=process.cwd();process.chdir(engine);try{if(cli.codeHash()!==job.codeHash||hash(p.candidates())!==hash(job.candidates))throw new Error('Fixed hypotheses/code changed.');}finally{process.chdir(old);}
  return {dir,engine,p,job,input:verifyInput(dir)};
}
function report(timeframe){
  const {dir,p,job,input}=load(timeframe),file=path.join(dir,'report.json');if(fs.existsSync(file))return;
  const progress=path.join(dir,'progress.jsonl'),completed=fs.existsSync(progress)?fs.readFileSync(progress,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
  const periods=windows(input.from,input.to),results=[];
  for(const candidate of job.candidates){
    const rows=[];
    for(const period of periods){
      const key=hash({candidate,period}),prior=completed.find(row=>row.key===key);
      let row=prior;
      if(!row){status({ok:true,phase:'fixed-window-evaluation',timeframe,candidate:candidate.id,from:period.from,to:period.to});
        row={key,id:candidate.id,...period,metrics:p.simulate(input,candidate,period.from,period.to)};
        fs.appendFileSync(progress,JSON.stringify(row)+'\n');}
      rows.push(row);
    }
    const summary=p.summarize(rows),uncertainty=p.bootstrap(rows),gate=p.gates(summary,uncertainty);
    const fullFile=path.join(dir,`continuous-${hash(candidate).slice(0,16)}.json`);
    let continuous;
    if(fs.existsSync(fullFile))continuous=JSON.parse(fs.readFileSync(fullFile));
    else {continuous=p.simulate(input,candidate,input.from,input.to);writeOnce(fullFile,continuous);}
    results.push({id:candidate.id,summary,uncertainty,gate,continuous:{...continuous,pnl:undefined,blockers:undefined},positiveWindows:rows.filter(r=>r.metrics.returnPct>0).length,activeWindows:rows.filter(r=>r.metrics.trades>0).length,windows:rows.map(row=>({...row,metrics:{...row.metrics,pnl:undefined,blockers:undefined}}))});
  }
  const buyHold=periods.map(period=>({...period,...p.benchmark(input,period.from,period.to)}));
  const result={timeframe,input:hash(input),plan:hash(JSON.parse(fs.readFileSync(path.join(STUDY,'plan.json')))),from:input.from,to:input.to,results,
    benchmarks:buyHold,cashReturnPct:0,note:'Fixed-window exploratory diagnostics; no selection/promotion. Windows reset capital and liquidate at boundaries; continuous results are provided separately. Buy-and-hold has 100% exposure and is not risk-matched.',paperOnly:true};
  writeOnce(file,result);writeOnce(path.join(dir,'report.receipt.json'),{hash:hash(result)});
  status({ok:true,phase:'timeframe-complete',timeframe,configurations:results.length});
}
async function main(){
  const command=process.argv[2];
  if(command==='prepare')return prepare();
  if(command==='run')return report(process.argv[3]);
  throw new Error('Use prepare or run 1h|4h.');
}
if(require.main===module)main().catch(error=>{fs.mkdirSync(STUDY,{recursive:true});status({ok:false,error:error.stack});console.error(error.stack);process.exitCode=1;});
module.exports={windows,build,STUDY,FROM,hash,load,prepare,report};
