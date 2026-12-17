const fs=require('fs');
const path=require('path');
const p=require('../core/research/btcProtocol');

function codeHash() {
  const files=[];
  function visit(dir){for(const name of fs.readdirSync(dir).sort()){const file=path.join(dir,name);if(fs.statSync(file).isDirectory())visit(file);else if(file.endsWith('.js'))files.push([file.replace(/\\/g,'/'),fs.readFileSync(file,'utf8')]);}}
  visit('core');files.push(['cli/research_btc_protocol.js',fs.readFileSync(__filename,'utf8')]);
  return p.hash(files);
}
function seconds(value){const n=Date.parse(value)/1000;if(!Number.isInteger(n))throw new Error('UTC ISO date required.');return n;}
function args(){const a={command:process.argv[2]};for(let i=3;i<process.argv.length;i+=2){if(!process.argv[i].startsWith('--')||!process.argv[i+1])throw new Error('Use --name value options.');a[process.argv[i].slice(2)]=process.argv[i+1];}return a;}

async function download(interval,from,to) {
  const step=Number(interval)*60,all=[];
  let end=to*1000-1;
  while(end>=from*1000) {
    const url=new URL('https://api.bybit.com/v5/market/kline');
    url.search=new URLSearchParams({category:'spot',symbol:'BTCUSDT',interval,start:String(from*1000),end:String(end),limit:'1000'});
    let body;
    for(let attempt=0;attempt<5;attempt++) {
      try {
        const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
        if(!response.ok)throw new Error(`HTTP ${response.status}`);
        body=await response.json();if(body.retCode!==0)throw new Error(body.retMsg);
        break;
      } catch(error){if(attempt===4)throw error;await new Promise(r=>setTimeout(r,1000*2**attempt));}
    }
    const batch=body.result?.list;
    if(!batch?.length)break;
    const oldest=Math.min(...batch.map(r=>Number(r[0])));
    if(oldest>end)throw new Error('Provider pagination made no progress.');
    batch.forEach(r=>all.push({time:Number(r[0])/1000,open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])}));
    end=oldest-1;
    if(all.length%10000===0)process.stderr.write(`${interval}m: ${all.length} candles downloaded\n`);
    await new Promise(r=>setTimeout(r,150));
  }
  const bars=all.filter(b=>b.time>=from&&b.time<to).sort((a,b)=>a.time-b.time);
  p.validateBars(bars,step,from,to);
  return bars;
}

function loadDataset(dir){const d=JSON.parse(fs.readFileSync(path.join(dir,'dataset.json')));p.verify(d,codeHash());return d;}
function readStage(dir,name) {
  const result=JSON.parse(fs.readFileSync(path.join(dir,`${name}.json`)));
  const receipt=JSON.parse(fs.readFileSync(path.join(dir,`${name}.receipt.json`)));
  if(receipt.hash!==p.hash(result))throw new Error('Stage result differs from frozen receipt.');return result;
}
function saveStage(dir,name,result){p.writeOnce(path.join(dir,`${name}.json`),result);p.writeOnce(path.join(dir,`${name}.receipt.json`),{hash:p.hash(result)});}

async function main(a) {
  const dir=path.resolve(a.dataset||'reports/research-campaigns/btc-spot-v1');
  if(a.command==='fork-development') {
    if(!a.parent)throw new Error('Explicit --parent snapshot required.');
    const parent=path.resolve(a.parent);
    if(fs.existsSync(dir)||dir===parent)throw new Error('New experiment directory required.');
    if(['validation.started.json','holdout.started.json'].some(file=>fs.existsSync(path.join(parent,file))))throw new Error('Cannot reuse reserved data after parent validation/holdout was consumed.');
    const previous=JSON.parse(fs.readFileSync(path.join(parent,'dataset.json')));p.verify(previous);
    const snapshot=p.freeze(previous.execution,previous.venue,{from:previous.manifest.from,to:previous.manifest.to,asOf:previous.manifest.asOf,codeHash:codeHash()});
    snapshot.manifest.parent={directory:parent,manifestHash:p.hash(previous.manifest),reason:'New predeclared BTC 15m price-action hypotheses; parent reserved periods were not evaluated.'};
    fs.mkdirSync(dir,{recursive:true});p.writeOnce(path.join(dir,'dataset.json'),snapshot);
    p.writeOnce(path.join(dir,'hypotheses.json'),{candidates:p.candidates(),scope:'BTCUSDT 15m only',validation:'unvalidated',paperOnly:true});
    console.log(JSON.stringify({status:'FROZEN_NEW_HYPOTHESES',directory:dir,candidates:p.candidates().length},null,2));return;
  }
  if(a.command==='prepare') {
    if(fs.existsSync(dir))throw new Error('Snapshot directory exists; never overwrite an experiment.');
    const from=seconds(a.from),to=seconds(a.to);
    p.split(from,to);
    if(to>Date.now()/1000)throw new Error('Future or unclosed data requested.');
    if(!(a.fetch==='true'||(a.input&&a.venue)))throw new Error('Provide --input 5m.json --venue 15m.json or --fetch true. Inputs must be Bybit BTCUSDT spot.');
    const lower=a.fetch==='true'?await download('5',from,to):JSON.parse(fs.readFileSync(a.input));
    const venue=a.fetch==='true'?await download('15',from,to):JSON.parse(fs.readFileSync(a.venue));
    const snapshot=p.freeze(lower,venue,{from,to,asOf:Math.floor(Date.now()/1000),codeHash:codeHash()});
    fs.mkdirSync(dir,{recursive:true});p.writeOnce(path.join(dir,'dataset.json'),snapshot);
    console.log(JSON.stringify({status:'FROZEN',directory:dir,manifest:snapshot.manifest},null,2));return;
  }
  if(a.command==='readiness') {
    const input=a.input||'.research-cache/bybit_BTCUSDT_5m.json';
    const bars=JSON.parse(fs.readFileSync(input));
    const from=seconds(a.from),to=seconds(a.to);
    let reason=null;
    try{p.split(from,to);p.validateBars(bars.filter(b=>b.time>=from&&b.time<to),300,from,to);}catch(error){reason=error.message;}
    const result={status:reason?'INSUFFICIENT_EVIDENCE':'COVERAGE_AVAILABLE_NOT_VERIFIED',reason,input,
      warning:'A linear/perpetual cache is not spot input. No automatic substitution is permitted.',availableBars:bars.length,
      availableFirst:bars[0]?.time,availableLast:bars.at(-1)?.time,policy:p.POLICY,paperOnly:true};
    if(a.report)p.writeOnce(a.report,result);console.log(JSON.stringify(result,null,2));return;
  }
  const dataset=loadDataset(dir);
  if(a.command==='ablate') {
    const dev=readStage(dir,'development'),w=dataset.manifest.windows,rows=[];
    p.writeOnce(path.join(dir,'ablation.started.json'),{at:new Date().toISOString(),developmentHash:p.hash(dev)});
    for(const strategy of [...new Set(dev.grid.map(c=>c.strategy))]) {
      const best=dev.trials.filter(t=>t.from===w.developmentStart&&t.to===w.validationStart&&dev.grid.find(c=>c.id===t.id)?.strategy===strategy)
        .sort((a,b)=>(b.metrics.returnPct-b.metrics.drawdownPct)-(a.metrics.returnPct-a.metrics.drawdownPct))[0];
      if(!best)continue;
      const original=dev.grid.find(c=>c.id===best.id);
      for(const feature of ['candles','volume','context','divergence']) {
        const metrics=p.simulate(dataset,{...original,params:{...original.params,disableFeature:feature}},w.developmentStart,w.validationStart);
        const row={strategy,candidate:best.id,removed:feature,baseline:best.metrics,metrics,returnDifferencePct:metrics.returnPct-best.metrics.returnPct};
        rows.push(row);fs.appendFileSync(path.join(dir,'ablation-progress.jsonl'),JSON.stringify({...row,baseline:undefined,metrics:{...metrics,pnl:undefined}})+'\n');
      }
    }
    saveStage(dir,'ablation',{scope:'Development-only descriptive comparisons; not independent evidence or a reason to retune reserved data.',rows,paperOnly:true});return;
  }
  if(a.command==='observe-start') {
    const state={start:Math.ceil(Date.now()/900000)*900,candidates:p.candidates(),dataset:p.hash(dataset.manifest),
      createdAt:new Date().toISOString(),validation:'unvalidated research hypotheses; not promoted paper/live strategies',paperOnly:true};
    saveStage(dir,'research-observer',state);console.log(JSON.stringify({status:'FORWARD_RESEARCH_STARTED',start:state.start,candidates:state.candidates.length}));return;
  }
  if(a.command==='observe-tick') {
    const state=readStage(dir,'research-observer'),to=Math.floor(Date.now()/900000)*900;
    if(state.dataset!==p.hash(dataset.manifest))throw new Error('Research observer dataset changed.');
    if(to<=state.start){console.log('Awaiting first complete forward 15m candle.');return;}
    const marker=path.join(dir,`observer-${to}.started.json`);
    if(fs.existsSync(marker)){console.log('Forward interval already observed.');return;}
    const lower=await download('5',state.start-p.POLICY.warmupSeconds,to);
    const forward={execution:lower,signals:p.aggregate(lower,900)};
    p.writeOnce(marker,{at:new Date().toISOString(),from:state.start,to});
    const rows=state.candidates.map(c=>({id:c.id,strategy:c.strategy,metrics:p.simulate(forward,c,state.start,to)}));
    fs.appendFileSync(path.join(dir,'research-observer-ledger.jsonl'),JSON.stringify({from:state.start,to,rows,paperOnly:true,
      warning:'Forward closed-candle simulation, not actual exchange fills. No automatic promotion or reoptimization.'})+'\n');
    console.log(JSON.stringify({status:'FORWARD_INTERVAL_OBSERVED',to,candidates:rows.length}));return;
  }
  if(a.command==='develop') {
    p.writeOnce(path.join(dir,'develop.started.json'),{at:new Date().toISOString(),dataset:p.hash(dataset.manifest)});
    const result=p.develop(dataset,undefined,(trial,phase)=>{
      const {pnl,...metrics}=trial.metrics;
      const progress={at:new Date().toISOString(),phase,id:trial.id,from:trial.from,to:trial.to,metrics};
      fs.appendFileSync(path.join(dir,'development-progress.jsonl'),JSON.stringify(progress)+'\n');
      process.stdout.write(JSON.stringify(progress)+'\n');
    });saveStage(dir,'development',result);console.log(JSON.stringify({status:result.status,summary:result.summary,gate:result.gate},null,2));return;
  }
  if(['validate','holdout'].includes(a.command)) {
    const dev=readStage(dir,'development');
    if(a.command==='holdout') {
      const val=readStage(dir,'validation');
      if(!val.gate.pass||val.developmentHash!==p.hash(dev))throw new Error('Final holdout is not eligible.');
    }
    if(!dev.candidate||!dev.gate.pass)throw new Error('Development gates did not pass.');
    const phase=a.command==='validate'?'validation':'holdout';
    // Write before reading reserved bars. A crash consumes the attempt too.
    p.writeOnce(path.join(dir,`${phase}.started.json`),{at:new Date().toISOString(),developmentHash:p.hash(dev)});
    const result=p.evaluate(dataset,dev,phase);saveStage(dir,phase,result);
    console.log(JSON.stringify(result,null,2));return;
  }
  if(a.command==='paper-plan') {
    const dev=readStage(dir,'development'),holdout=readStage(dir,'holdout');
    if(!holdout.gate.pass||holdout.developmentHash!==p.hash(dev))throw new Error('Holdout failed; no paper promotion.');
    const result={status:'PLAN_ONLY',candidate:dev.candidate,dataset:p.hash(dataset.manifest),holdout:p.hash(holdout),
      minimumDays:p.POLICY.paperDays,minimumTrades:p.POLICY.paperMinTrades,compare:['fills','slippage','fees','missed signals','drawdown'],
      instructions:'Create a separate spot paper ledger; never overwrite existing candidate states. Observe at least 84 days AND 30 trades. No live orders.',paperOnly:true};
    p.writeOnce(path.join(dir,'forward-paper-plan.json'),result);console.log(JSON.stringify(result,null,2));return;
  }
  if(a.command==='paper-start') {
    const dev=readStage(dir,'development'),holdout=readStage(dir,'holdout');
    if(!holdout.gate.pass||holdout.developmentHash!==p.hash(dev))throw new Error('A passed final holdout is required.');
    const state={candidate:dev.candidate,holdout:p.hash(holdout),dataset:p.hash(dataset.manifest),
      start:Math.ceil(Date.now()/900000)*900,createdAt:new Date().toISOString(),paperOnly:true};
    saveStage(dir,'forward-paper',state);console.log(JSON.stringify(state,null,2));return;
  }
  if(a.command==='paper-tick') {
    const state=readStage(dir,'forward-paper');
    if(state.dataset!==p.hash(dataset.manifest))throw new Error('Paper dataset changed.');
    const lock=path.join(dir,'paper-tick.lock');p.writeOnce(lock,{at:new Date().toISOString()});
    try {
      const to=Math.floor(Date.now()/900000)*900;
      if(to<=state.start)throw new Error('Await the first complete forward candle.');
      const lower=await download('5',state.start-p.POLICY.warmupSeconds,to);
      const forward={execution:lower,signals:p.aggregate(lower,900)};
      // Recompute from the immutable forward start, never from the training window.
      const metrics=p.simulate(forward,state.candidate,state.start,to);
      const days=(to-state.start)/86400;
      const record={at:new Date().toISOString(),from:state.start,to,days,metrics,paperOnly:true,
        status:days>=p.POLICY.paperDays&&metrics.trades>=p.POLICY.paperMinTrades?'REVIEW_REQUIRED':'OBSERVING',
        caveat:'Forward closed-candle paper model; not live execution or proof of obtainable fills.'};
      fs.appendFileSync(path.join(dir,'forward-paper-ledger.jsonl'),JSON.stringify(record)+'\n');
      console.log(JSON.stringify(record,null,2));
    } finally { fs.unlinkSync(lock); }
    return;
  }
  throw new Error('Commands: readiness, prepare, fork-development, develop, ablate, observe-start, observe-tick, validate, holdout, paper-plan, paper-start, paper-tick.');
}
if(require.main===module)main(args()).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={main,codeHash,download,readStage,saveStage,loadDataset};
