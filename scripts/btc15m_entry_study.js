const fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=path.resolve(__dirname,'..'),DIR=path.join(ROOT,'reports/research-campaigns/btc15m-entry-confirmation-v1');
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const hash=x=>digest(JSON.stringify(x));
function chooseFill(setup,bars,mode,family){
  if(mode==='immediate')return {fill:bars[0],reason:'immediate'};
  if(bars.length<3||bars.some((b,i)=>i&&b.time!==bars[i-1].time+300))return {reason:'missingExecution'};
  if(mode==='delay5m')return {fill:bars[1],reason:'fixedDelay'};
  if(family==='squeeze') {
    if(bars[0].close<=setup.priorHigh20)return {reason:'breakoutRejected'};
    return bars[1].close>setup.priorHigh20 ? {fill:bars[2],reason:'accepted'} : {reason:'breakoutRejected'};
  }
  for(let i=0;i<2;i++) {
    const b=bars[i],priorHigh=i?bars[i-1].high:setup.high;
    if(b.close>setup.ema20&&b.close>b.open&&b.close>priorHigh)return {fill:bars[i+1],reason:'reclaimed'};
  }
  return {reason:'reclaimExpired'};
}
function patch(source){
  let s=source.replace(/\r\n/g,'\n');
  function change(a,b){if(!s.includes(a)||s.indexOf(a)!==s.lastIndexOf(a))throw Error('Adapter anchor changed');s=s.replace(a,b);}
  change('var row = frame[i];\n    if (state.pendingExit',`var row = frame[i];
    if(options.entryAudit && (!options.tradeStartTime || row.time>=options.tradeStartTime)) {
      var auditEntry=entrySignal(frame,i,Object.assign({},state,{position:null,pendingEntry:null,cooldown:0}),params);
      if(auditEntry.passed)options.entryAudit({time:row.time,occupied:!!(state.position||state.pendingEntry),cooldown:state.cooldown});
    }
    if (state.pendingExit`);
  change('openPosition(state, frame, state.pendingEntry.signalIndex, i, state.pendingEntry.side, params, executionFillRow(execution, row.time));',`var decision=options.entryConfirmation ? options.entryConfirmation(frame[state.pendingEntry.signalIndex],execution.candles,row.time) : {fill:executionFillRow(execution,row.time)};
      if(decision.fill)openPosition(state, frame, state.pendingEntry.signalIndex, i, state.pendingEntry.side, params, decision.fill);`);
  return s;
}
function treeHash(dir){const rows=[];function walk(d){for(const f of fs.readdirSync(d).sort()){const p=path.join(d,f);if(fs.statSync(p).isDirectory())walk(p);else rows.push([path.relative(dir,p),digest(fs.readFileSync(p))]);}}walk(dir);return hash(rows);}
function prepare(){
  fs.mkdirSync(DIR,{recursive:true});const file=path.join(DIR,'plan.json');
  if(fs.existsSync(file))return JSON.parse(fs.readFileSync(file));
  const lab=require('./btc_exit_lab'),old=JSON.parse(fs.readFileSync(path.join(lab.DIR,'plan.json')));
  const engine=path.join(DIR,'engine');fs.cpSync(path.join(lab.DIR,'15m/engine'),engine,{recursive:true});
  const target=path.join(engine,'core/backtest/regimeTrend.js');fs.writeFileSync(target,patch(fs.readFileSync(target,'utf8')));
  const jobs=old.jobs.filter(j=>j.timeframe==='15m'&&j.mode==='original').flatMap(j=>['immediate','delay5m','confirmation'].map(mode=>({...j,mode,id:j.id+':'+mode,
    intendedTactic:(/Trend/.test(j.candidate.strategy)?'Btc15mPullbackReclaimV2':'Btc15mBreakoutAcceptanceV2')})));
  const plan={at:new Date().toISOString(),paperOnly:true,symbol:'BTCUSDT',inputHash:old.inputs['4h'],engineHash:treeHash(engine),runnerHash:digest(fs.readFileSync(__filename)),jobs,
    note:'Reused development only. 120/60 day chronological blocks. Fixed entries/exits/risk. Confirmation at completed 5m close, fill at following 5m open within 10 minutes. No promotion or reserved data.',
    screeningMinimumPerBlock:30};
  fs.writeFileSync(file,JSON.stringify(plan,null,2),{flag:'wx'});return plan;
}
async function main(){
  const plan=prepare();if(plan.runnerHash!==digest(fs.readFileSync(__filename))||plan.engineHash!==treeHash(path.join(DIR,'engine')))throw Error('Frozen study changed');
  const data=JSON.parse(fs.readFileSync(path.join(ROOT,'reports/research-campaigns/btc-fixed-history-v1/4h/input.json')));if(hash(data)!==plan.inputHash)throw Error('Input changed');
  const p=require(path.join(DIR,'engine/core/research/btcProtocol')),bt=require(path.join(DIR,'engine/core/backtest'));
  const signals=p.aggregate(data.execution,900),results=[];
  for(const job of plan.jobs){
    const file=path.join(DIR,hash(job).slice(0,16)+'.json');if(fs.existsSync(file)){results.push(JSON.parse(fs.readFileSync(file)));continue;}
    fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase:'running',job:job.id,done:results.length,total:plan.jobs.length}));
    const blocks={};
    for(const [block,from,to]of [['first',job.from,job.split],['later',job.split,job.to]]){
      const candles=signals.filter(b=>b.time>=from-p.POLICY.warmupSeconds&&b.time<to),execution=data.execution.filter(b=>b.time>=candles[0].time&&b.time<to),index=new Map(execution.map((b,i)=>[b.time,i]));
      const opportunities=[],decisions=[];
      const r=bt.runBacktestOnCandles({source:'bybit_spot',symbol:'BTCUSDT',strategy:job.candidate.strategy,interval:'15m',executionInterval:'5m',candles,executionCandles:execution,tradeStartTime:from,
        entryAudit:o=>opportunities.push(o),entryConfirmation:(setup,bars,time)=>{
          const i=index.get(time),d=chooseFill(setup,i===undefined?[]:bars.slice(i,i+3),job.mode,/Squeeze/.test(job.candidate.strategy)?'squeeze':'trend');
          decisions.push({setupTime:setup.time,decisionTime:d.fill?d.fill.time:time+600,fillTime:d.fill?.time??null,reason:d.reason});return d;
        },params:{...job.candidate.params,strictResearch:true,shortMode:false,reversionDirection:'long',accountEquity:10000,riskPct:.0025,maxPositionPct:100,maxNotional:10000,fillModel:'next-open',feePct:.1,slippagePct:.02}});
      let net=0,gross=0,costs=0,wins=0,losses=0,peak=10000,dd=0;
      for(const t of r.tradeList){if(t.entryFillTime<=t.entrySignalTime||t.exitFillTime<t.entryFillTime)throw Error('Chronology');net+=t.netPnl;gross+=t.grossPnl;costs+=t.feePaid+t.slippagePaid;wins+=Math.max(0,t.netPnl);losses+=Math.max(0,-t.netPnl);}
      if(Math.abs(gross-costs-net)>.05||Math.abs(10000+net-r.equityCurve.at(-1).equity)>.05)throw Error('Accounting');
      for(const x of [...r.equityCurve,...r.researchRiskCurve].sort((a,b)=>a.time-b.time)){peak=Math.max(peak,x.equity);dd=Math.max(dd,100*(peak-x.equity)/peak);}
      blocks[block]={from,to,trades:r.tradeList.length,net,gross,costs,returnPct:net/100,profitFactor:losses?wins/losses:null,drawdownPct:dd,adequateSample:r.tradeList.length>=30,opportunities,decisions,tradeList:r.tradeList};
    }
    const result={id:job.id,tactic:job.intendedTactic,mode:job.mode,blocks,paperOnly:true};fs.writeFileSync(file,JSON.stringify(result,null,2),{flag:'wx'});results.push(result);
  }
  fs.writeFileSync(path.join(DIR,'report.json'),JSON.stringify({at:new Date().toISOString(),planHash:hash(plan),note:plan.note,results},null,2));
  fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase:'complete',jobs:results.length,paperOnly:true}));
  console.log(JSON.stringify(results.map(r=>({id:r.id,first:r.blocks.first.net,later:r.blocks.later.net,trades:[r.blocks.first.trades,r.blocks.later.trades]})),null,2));
}
if(require.main===module)main().catch(e=>{fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase:'failed',error:e.stack}));console.error(e);process.exitCode=1;});
module.exports={chooseFill,patch};
