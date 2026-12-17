const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const ROOT=path.resolve(__dirname,'..'),DIR=path.join(ROOT,'reports/research-campaigns/btc-exit-lab-v1'),DAY=86400;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const write=(file,x)=>fs.writeFileSync(file,JSON.stringify(x,null,2),{flag:'wx'});
const MODES=[
  {id:'original',params:{}},
  {id:'trail-only',params:{researchExitMode:'adaptive',captureTrailMultiplier:1.5}},
  {id:'partial25-at-1R-and-2R',params:{researchExitMode:'staged',captureTargets:[1,2],captureFraction:.25,captureTrailMultiplier:1.5}},
  {id:'partial50-at-1R',params:{researchExitMode:'staged',captureTargets:[1],captureFraction:.5,captureTrailMultiplier:1.5}},
  {id:'5m-momentum-next-open',params:{researchExitMode:'momentum',captureTrailMultiplier:1.5}}
];
function patchEngine(text){
  text=text.replace(/\r\n/g,'\n');
  const change=(from,to)=>{if(!text.includes(from))throw new Error('Exit adapter source changed: '+from);text=text.split(from).join(to);};
  change('for (var level of [1,2])','for (var level of (params.captureTargets || [1,2]))');
  change('position.originalSize*.25','position.originalSize*Number(params.captureFraction || .25)');
  change("var multiplier = params.researchExitMode==='adaptive' && gainR>=2 ? .75 : 1.5;","var multiplier = Number(params.captureTrailMultiplier || (params.researchExitMode==='adaptive' && gainR>=2 ? .75 : 1.5));");
  change('var exit = executionExitSignal(position, row, execution.interval);',`if (position.capturePending && row.time >= position.capturePending.readyAt) {
      closePositionAtFillRow(state,frame,row,row.open,'Research momentum next-open exit',params,{signalIndex:signalIndex,signalTime:position.capturePending.signalTime,signalPrice:row.open,kind:'soft-execution-exit'});
      execution.diagnostics.exitsOnExecutionCandles += 1;
      return true;
    }
    var exit = executionExitSignal(position, row, execution.interval);`);
  change('if (exit) {\n      execution.diagnostics.exitsOnExecutionCandles += 1;',"if (exit) {\n      if(exit.kind==='take-profit' && params.researchExitMode==='staged')researchPartialProfits(state,position,row,params);\n      execution.diagnostics.exitsOnExecutionCandles += 1;");
  change("closePositionAtFillRow(state,frame,row,row.close,'Research momentum profit exit',params,{signalIndex:signalIndex,signalTime:row.time,signalPrice:row.close,kind:'soft-execution-exit'});\n          execution.diagnostics.exitsOnExecutionCandles += 1;\n          return true;",
    "position.capturePending={readyAt:row.time+executionIntervalSeconds(execution.interval),signalTime:row.time+executionIntervalSeconds(execution.interval)};");
  change('var adverse = row.low <= position.trailingStop ? Math.min(row.open, position.trailingStop) : row.low;',
    'var adverse = position.capturePending && row.time >= position.capturePending.readyAt ? row.open : row.low <= position.trailingStop ? Math.min(row.open, position.trailingStop) : row.low;');
  return text;
}
function build(tf){
  const engine=path.join(DIR,tf,'engine');if(fs.existsSync(path.join(engine,'exit-adapter.ready.json')))return engine;
  if(fs.existsSync(path.join(DIR,'plan.json')))throw new Error('Cannot rebuild a frozen engine.');
  fs.mkdirSync(engine,{recursive:true});
  if(tf==='15m'){
    fs.cpSync(path.join(ROOT,'core'),path.join(engine,'core'),{recursive:true});fs.mkdirSync(path.join(engine,'cli'),{recursive:true});
    fs.copyFileSync(path.join(ROOT,'cli/research_btc_protocol.js'),path.join(engine,'cli/research_btc_protocol.js'));
  }else fs.cpSync(path.join(ROOT,`reports/research-campaigns/btc-fixed-history-v1/${tf}/engine`),engine,{recursive:true});
  const file=path.join(engine,'core/backtest/regimeTrend.js');fs.writeFileSync(file,patchEngine(fs.readFileSync(file,'utf8')));
  write(path.join(engine,'exit-adapter.ready.json'),{createdAt:new Date().toISOString()});
  return engine;
}
function interfaces(tf){const engine=path.join(DIR,tf,'engine');return {engine,p:require(path.join(engine,'core/research/btcProtocol')),cli:require(path.join(engine,'cli/research_btc_protocol')),backtest:require(path.join(engine,'core/backtest'))};}
function codeHash(tf){const {engine,cli}=interfaces(tf),old=process.cwd();process.chdir(engine);try{return cli.codeHash();}finally{process.chdir(old);}}
function prepare(){
  fs.mkdirSync(DIR,{recursive:true});const file=path.join(DIR,'plan.json');if(fs.existsSync(file))return;
  for(const tf of ['15m','1h','4h'])build(tf);
  const end=Date.UTC(2025,9,6)/1000,jobs=[];
  const p15=interfaces('15m').p,p1=interfaces('1h').p,p4=interfaces('4h').p;
  const entries15=p15.candidates().filter(c=>/TrendPullback|SqueezeExpansion/.test(c.strategy)&&c.params.setupProfile==='selective');
  const entry1=p1.candidates().find(c=>c.id==='Btc1hSqueezeExpansionV2:3:8:baseline');
  const entry4=p4.candidates().find(c=>c.strategy==='Btc4hSimpleBreakoutBaselineV1');
  if(entries15.length!==4||!entry1||!entry4)throw new Error('Expected frozen entry hypotheses missing.');
  for(const [tf,entries,from,split]of [['15m',entries15,end-180*DAY,end-60*DAY],['1h',[entry1],end-730*DAY,end-365*DAY]])
    for(const entry of entries)for(const mode of MODES)jobs.push({id:`${tf}:${entry.id}:${mode.id}`,timeframe:tf,candidate:{...entry,params:{...entry.params,...mode.params}},mode:mode.id,from,split,to:end,stress:{}});
  for(const stress of [{id:'base',fees:1,slippage:1},{id:'double-cost',fees:2,slippage:2},{id:'one-signal-bar-delay',delay:1}])
    jobs.push({id:'4h:breakout:'+stress.id,timeframe:'4h',candidate:entry4,mode:stress.id,from:Date.UTC(2022,0,1)/1000,split:Date.UTC(2024,0,1)/1000,to:end,stress});
  const inputs={};for(const tf of ['1h','4h'])inputs[tf]=JSON.parse(fs.readFileSync(path.join(ROOT,`reports/research-campaigns/btc-fixed-history-v1/${tf}/input.receipt.json`))).hash;
  write(file,{createdAt:new Date().toISOString(),symbol:'BTCUSDT',paperOnly:true,jobs,inputs,engineHashes:Object.fromEntries(['15m','1h','4h'].map(tf=>[tf,codeHash(tf)])),
    runnerHash:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),
    note:'Fixed entries, exploratory reused development history. Later screening block is not an independent holdout. No automatic parameter selection, reserved evaluation or promotion.',
    execution:'Real 5m candles; momentum reacts only at the next 5m open. No invented 1m/3m history. Stops precede partial targets on ambiguous candles.'});
}
function input(tf,plan){
  const source=tf==='15m'?'4h':tf,file=path.join(ROOT,`reports/research-campaigns/btc-fixed-history-v1/${source}/input.json`),d=JSON.parse(fs.readFileSync(file));
  if(hash(d)!==plan.inputs[source])throw new Error('Input hash mismatch.');
  if(tf==='15m')d.signals=interfaces(tf).p.aggregate(d.execution,900);return d;
}
function evaluate(job,plan,dataset){
  const {p,backtest}=interfaces(job.timeframe),candidate=job.candidate;
  const score=(from,to)=>{
    const candles=dataset.signals.filter(b=>b.time>=from-p.POLICY.warmupSeconds&&b.time<to),lower=dataset.execution.filter(b=>b.time>=candles[0].time&&b.time<to);
    const result=backtest.runBacktestOnCandles({source:'bybit_spot',symbol:'BTCUSDT',strategy:candidate.strategy,interval:job.timeframe,executionInterval:'5m',candles,executionCandles:lower,tradeStartTime:from,
      params:{...candidate.params,strictResearch:true,shortMode:false,reversionDirection:'long',accountEquity:10000,riskPct:.0025,maxPositionPct:100,maxNotional:10000,fillModel:'next-open',
        feePct:.1*(job.stress.fees||1),slippagePct:.02*(job.stress.slippage||1),entryDelayBars:job.stress.delay||0}});
    const trades=result.tradeList,total=trades.reduce((a,t)=>({net:a.net+t.netPnl,gross:a.gross+t.grossPnl,fees:a.fees+t.feePaid,slippage:a.slippage+t.slippagePaid}),{net:0,gross:0,fees:0,slippage:0});
    if(Math.abs(10000+total.net-result.equityCurve.at(-1).equity)>.02||Math.abs(total.gross-total.fees-total.slippage-total.net)>.05)throw new Error('Partial-exit accounting mismatch.');
    if(trades.some(t=>t.entryFillTime<=t.entrySignalTime||t.exitFillTime<t.entryFillTime))throw new Error('Fill chronology mismatch.');
    const wins=trades.reduce((s,t)=>s+Math.max(0,t.netPnl),0),losses=trades.reduce((s,t)=>s+Math.max(0,-t.netPnl),0),byExit={};
    for(const t of trades){const e=byExit[t.exitReason]||(byExit[t.exitReason]={trades:0,net:0,gross:0,costs:0});e.trades++;e.net+=t.netPnl;e.gross+=t.grossPnl;e.costs+=t.feePaid+t.slippagePaid;}
    let peak=10000,dd=0;for(const row of [...result.equityCurve,...result.researchRiskCurve].filter(r=>r.time>=from).sort((a,b)=>a.time-b.time)){peak=Math.max(peak,row.equity);dd=Math.max(dd,100*(peak-row.equity)/peak);}
    return {from,to,trades:trades.length,tradesPer30Days:trades.length/((to-from)/DAY)*30,returnPct:total.net/100,profitFactor:losses?wins/losses:wins?999:0,drawdownPct:dd,total,byExit,
      partialFills:trades.reduce((s,t)=>s+(t.partialExits?.length||0),0),meanGivebackR:trades.some(t=>Number.isFinite(t.givebackR))?trades.filter(t=>Number.isFinite(t.givebackR)).reduce((s,t)=>s+t.givebackR,0)/trades.filter(t=>Number.isFinite(t.givebackR)).length:null,
      topFiveRemovedNet:total.net-trades.map(t=>t.netPnl).sort((a,b)=>b-a).slice(0,5).reduce((s,x)=>s+Math.max(0,x),0)};
  };
  return {id:job.id,timeframe:job.timeframe,mode:job.mode,first:score(job.from,job.split),later:score(job.split,job.to),paperOnly:true};
}
async function main(){
  prepare();const plan=JSON.parse(fs.readFileSync(path.join(DIR,'plan.json')));
  if(plan.runnerHash!==crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'))throw new Error('Frozen runner changed.');
  for(const tf of ['15m','1h','4h'])if(codeHash(tf)!==plan.engineHashes[tf])throw new Error('Frozen engine changed.');
  const results=[];
  for(const tf of ['15m','1h','4h']){const dataset=input(tf,plan);
    for(const job of plan.jobs.filter(j=>j.timeframe===tf)){
      const file=path.join(DIR,hash(job).slice(0,16)+'.json');let result;
      if(fs.existsSync(file))result=JSON.parse(fs.readFileSync(file));
      else{fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase:'evaluating',id:job.id,paperOnly:true}));result=evaluate(job,plan,dataset);write(file,result);}
      results.push(result);
    }
  }
  write(path.join(DIR,'report.json'),{at:new Date().toISOString(),plan:hash(plan),results,paperOnly:true,note:plan.note});
  fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase:'complete',jobs:results.length,paperOnly:true}));
}
if(require.main===module)main().catch(error=>{fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase:'failed',error:error.stack,paperOnly:true}));console.error(error.stack);process.exitCode=1;});
module.exports={patchEngine,build,prepare,interfaces,DIR,MODES};
