const fs=require('fs'),path=require('path'),crypto=require('crypto');
const stats=require('./btc_entry_quality_metrics'),{aggregate}=require('./btc_historical_engine_audit'),v4=require('./btc_entry_comparison_v4');
const BASE=path.resolve(__dirname,'../reports/research-campaigns'),DIR=path.join(BASE,'btc-opportunity-panels-v1');
const read=f=>JSON.parse(fs.readFileSync(f)),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const once=(f,x)=>fs.writeFileSync(f,JSON.stringify(x,null,2),{flag:'wx'});
const sourceHash=()=>hash(['btc_opportunity_panels.js','btc_entry_quality_metrics.js','btc_historical_engine_audit.js'].map(f=>[f,fs.readFileSync(path.join(__dirname,f),'utf8')]));
function panels(){return Array.from({length:7},(_,i)=>{const year=2022+Math.floor(i/2),month=i%2*6;return {id:`${year}-H${i%2+1}`,from:Date.UTC(year,month,1)/1000,to:Date.UTC(year,month+6,1)/1000,role:i<4?'discovery':'reused-historical-confirmation'};});}
function enrich(bars){
 let e50=null,e200=null,atr=null;const out=[];
 bars.forEach((b,i)=>{e50=e50===null?b.close:e50+(b.close-e50)*2/51;e200=e200===null?b.close:e200+(b.close-e200)*2/201;
  const tr=i?Math.max(b.high-b.low,Math.abs(b.high-bars[i-1].close),Math.abs(b.low-bars[i-1].close)):b.high-b.low;atr=atr===null?tr:atr+(tr-atr)*2/15;
  const prior=out[i-24],regime=prior&&e50>e200&&e50>prior.ema50?'bullish':prior&&e50<e200&&e50<prior.ema50?'bearish':'ranging';
  out.push({...b,ema50:e50,ema200:e200,atr14:atr,regime});});return out;
}
function entry(frame,i,model,lookback=8,threshold=1){
 const b=frame[i],a=frame[i-lookback];if(i<600||!a||!(b.atr14>0)||b.regime!==model.regime)return false;
 const move=(b.close-a.close)/b.atr14;return model.family==='momentum'?move>=threshold:move<=-threshold;
}
function models(){const out=[];for(const [timeframe,seconds]of [['15m',900],['1h',3600],['4h',14400]])for(const family of ['momentum','reversal'])for(const regime of ['bullish','ranging','bearish'])for(const horizon of [4,16,48])out.push({id:`${timeframe}-${family}-${regime}-${horizon}`,timeframe,seconds,family,regime,horizon,tactic:`Btc${timeframe}${family==='momentum'?'Momentum':'DownMoveReversal'}H${horizon}V1`});return out;}
function prepare(){
 const file=path.join(DIR,'plan.json');if(fs.existsSync(file))return read(file);if(fs.existsSync(DIR))throw Error('Unplanned opportunity directory requires audit');
 const parent=read(path.join(BASE,'btc-entry-comparison-v4/plan.json'));v4.verify(parent);
 const plan={at:new Date().toISOString(),symbol:'BTCUSDT',paperOnly:true,sourceHash:sourceHash(),parentHash:hash(parent),inputHash:parent.inputHash,panels:panels(),models:models(),lookback:8,thresholdAtr:1,
  feePct:.1,slippagePct:.02,alpha:.05/54,bootstrapReplicates:5000,
  stabilityGrid:{lookbacks:[4,8,16],thresholds:[.75,1,1.25]},
  discoveryGate:'At least 100 nonoverlapping episodes total, >=20 in every discovery panel; normal-cost mean positive in >=3/4 panels; pooled weekly-bootstrap lower bounds positive for doubled-cost return and excess over week/regime-matched random-entry expectation. One model per timeframe ranked by median discovery-panel net return. No confirmation result used in ranking.',
  stabilityGate:'Center remains fixed at lookback 8, threshold 1 ATR. At least five of nine neighbors must meet discovery gate; center must meet every historical confirmation panel: >=20 episodes, positive normal/double-cost/delayed-entry means. Center exact matched-random comparisons need >=80/100 valid draws and positive adjusted pooled confirmation excess lower bound.',
  exits:[{id:'baseline',params:{}},{id:'target-2R',params:{takeProfitAtr:6,trailingActivationR:100000,breakEvenAtR:100000}},{id:'partial50-trail',params:{researchExitMode:'staged',captureTargets:[1],captureFraction:.5,captureTrailMultiplier:1.5}}],
  exitGate:'Only stable confirmed centers earn actual risk-sized engine tests, same entry with three fixed exit policies across all seven panels and base/double-cost/delayed-entry stresses. No automatic promotion or fresh validation.',
  evidence:'All panels are reused development history. Confirmation is chronological but already inspected in earlier studies, not independent validation. Data ends before existing reserved validation. No live orders, leverage, candidate reset or holdout access.',
  benchmark:'Discovery uses the analytic equal-frequency random-entry expectation, exactly weighted by each sample calendar week and causal regime. Overlapping pool returns are not independent trades; weekly bootstrap is descriptive. Exact nonoverlapping matched random draws are additionally required for selected centers.',
  execution:'Long spot, next signal open, fixed future open. Nonoverlapping episodes, complete real 5m paths only, no truncated endpoints. One extra signal-bar delay is measured separately; MFE is not an achievable exit.'};
 fs.mkdirSync(DIR);once(file,plan);once(path.join(DIR,'plan.receipt.json'),{hash:hash(plan)});return plan;
}
function verify(plan){if(hash(plan)!==read(path.join(DIR,'plan.receipt.json')).hash||sourceHash()!==plan.sourceHash)throw Error('Frozen panel protocol changed');const parent=read(path.join(BASE,'btc-entry-comparison-v4/plan.json'));v4.verify(parent);if(hash(parent)!==plan.parentHash)throw Error('Parent changed');return parent;}
function status(phase,extra={}){fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase,symbol:'BTCUSDT',paperOnly:true,...extra},null,2));}
function context(model,panel,execution){
 const lower=execution.filter(b=>b.time>=panel.from-600*model.seconds&&b.time<panel.to),protocol=require(path.join(BASE,'btc-entry-comparison-v4',model.timeframe,'engine/core/research/btcProtocol'));
 protocol.validateBars(lower,300,panel.from-600*model.seconds,panel.to);
 return {frame:enrich(aggregate(lower,model.seconds)),map:new Map(lower.map(b=>[b.time,b])),cache:new Map()};
}
function episodes(ctx,model,panel){
 const key=model.horizon;if(ctx.cache.has(key))return ctx.cache.get(key);const rows=[];
 for(let i=600;i<ctx.frame.length;i++){const b=ctx.frame[i];if(b.time<panel.from)continue;
  const row=stats.episode(b.time,model.seconds,model.horizon,b.regime,ctx.map,panel.to);if(!row)continue;
  const delayed=stats.episode(b.time+model.seconds,model.seconds,model.horizon,b.regime,ctx.map,panel.to);rows.push({index:i,...row,delayedNetBps:delayed?.netBps??null});
 }ctx.cache.set(key,rows);return rows;
}
function score(ctx,model,panel,lookback=8,threshold=1){
 const pool=episodes(ctx,model,panel),group=new Map();for(const r of pool){if(!group.has(r.stratum))group.set(r.stratum,[]);group.get(r.stratum).push(r.netBps);}
 const means=new Map([...group].map(([k,v])=>[k,stats.mean(v)]));
 const rows=stats.nonoverlap(pool.filter(r=>entry(ctx.frame,r.index,model,lookback,threshold))).map(r=>({...r,excessBps:r.netBps-means.get(r.stratum)}));
 return {id:model.id,panel:panel.id,role:panel.role,lookback,threshold,metrics:{...stats.summary(rows),meanDelayedNetBps:stats.mean(rows.map(r=>r.delayedNetBps).filter(Number.isFinite)),delayComplete:rows.filter(r=>Number.isFinite(r.delayedNetBps)).length,meanExcessBps:stats.mean(rows.map(r=>r.excessBps))},rows};
}
function discoveryGate(cells,plan){
 const all=cells.flatMap(c=>c.rows),positive=cells.filter(c=>c.metrics.meanNetBps>0).length;
 const absolute=stats.weeklyInterval(all,'doubleCostNetBps',plan.alpha,stats.seed(cells[0]?.id+':absolute'),plan.bootstrapReplicates),excess=stats.weeklyInterval(all,'excessBps',plan.alpha,stats.seed(cells[0]?.id+':excess'),plan.bootstrapReplicates);
 const failures=[];if(all.length<100||cells.length!==4||cells.some(c=>c.rows.length<20))failures.push('insufficient_discovery_samples');if(positive<3)failures.push('unstable_panel_profitability');if(!(absolute.lower>0))failures.push('no_cost_stressed_edge');if(!(excess.lower>0))failures.push('no_random_expectation_excess');
 return {passed:!failures.length,failures,episodes:all.length,positivePanels:positive,absolute,excess};
}
function median(a){const s=[...a].sort((x,y)=>x-y);return s.length?s[Math.floor(s.length/2)]:-Infinity;}
function select(discovery,plan){return ['15m','1h','4h'].flatMap(tf=>{const ranked=plan.models.filter(m=>m.timeframe===tf).map(model=>{const cells=discovery.filter(c=>c.id===model.id);return {model,gate:discoveryGate(cells,plan),median:median(cells.map(c=>c.metrics.meanNetBps))};}).filter(r=>r.gate.passed).sort((a,b)=>b.median-a.median||a.model.id.localeCompare(b.model.id));return ranked.slice(0,1);});}
function exitTest(model,panel,stress,policy,parent,execution){
 const engine=path.join(BASE,'btc-entry-comparison-v4',model.timeframe,'engine'),p=require(path.join(engine,'core/research/btcProtocol')),bt=require(path.join(engine,'core/backtest'));
 const control=parent.jobs.find(j=>j.timeframe===model.timeframe),warmup=Math.max(600*model.seconds,p.POLICY.warmupSeconds),lower=execution.filter(b=>b.time>=panel.from-warmup&&b.time<panel.to);p.validateBars(lower,300,panel.from-warmup,panel.to);
 const candles=aggregate(lower,model.seconds),features=enrich(candles),signalTimes=new Set(features.filter((b,i)=>b.time>=panel.from&&entry(features,i,model)).map(b=>b.time));
 const r=bt.runBacktestOnCandles({source:'bybit_spot',symbol:'BTCUSDT',strategy:control.candidate.strategy,interval:model.timeframe,executionInterval:'5m',candles,executionCandles:lower,tradeStartTime:panel.from,
  customEntry:(frame,i,s)=>({passed:signalTimes.has(frame[i].time)&&!s.position&&!s.pendingEntry&&!(s.cooldown>0),side:'long',blockers:[]}),
  params:{...control.candidate.params,...policy.params,maxHoldBars:model.horizon,minHoldBars:0,strictResearch:true,shortMode:false,riskPct:.0025,maxPositionPct:100,maxNotional:10000,accountEquity:10000,fillModel:'next-open',feePct:.1*stress.cost,slippagePct:.02*stress.cost,entryDelayBars:stress.delay}});
 const m=v4.metrics(r,panel.from,model.seconds,stress.delay);return {id:model.id,tactic:model.tactic,panel:panel.id,policy:policy.id,stress:stress.id,metrics:m,tradeList:r.tradeList,note:'Retains existing-engine protective/soft exits; variant labels are not pure target-only promises.'};
}
function main(){
 const plan=prepare(),parent=verify(plan);if(fs.existsSync(path.join(DIR,'report.json'))){console.log('Completed panel study preserved');return;}
 once(path.join(DIR,'started.json'),{at:new Date().toISOString(),pid:process.pid,planHash:hash(plan)});
 const input=read(path.join(BASE,'btc-fixed-history-v1/4h/input.json'));if(hash(input)!==plan.inputHash||input.execution.at(-1).time>=1759708800)throw Error('Historical receipt or reserved-data boundary failed');
 const contexts=new Map(),get=(m,p)=>{const k=m.timeframe+':'+p.id;if(!contexts.has(k))contexts.set(k,context(m,p,input.execution));return contexts.get(k);};
 const discovery=[];
 for(const tf of ['15m','1h','4h'])for(const panel of plan.panels.filter(p=>p.role==='discovery')){
  for(const model of plan.models.filter(m=>m.timeframe===tf)){status('opportunity-discovery',{done:discovery.length,total:216,model:model.id,panel:panel.id});discovery.push(score(get(model,panel),model,panel));}
  contexts.delete(tf+':'+panel.id);
 }
 const gates=plan.models.map(m=>({id:m.id,...discoveryGate(discovery.filter(c=>c.id===m.id),plan)})),selected=select(discovery,plan);
 once(path.join(DIR,'discovery.json'),{at:new Date().toISOString(),gates,selected,cells:discovery.map(({rows,...r})=>r)});
 const stability=[],confirmation=[],eligible=[];
 for(const pick of selected){const model=pick.model,grid=[];
  for(const lookback of plan.stabilityGrid.lookbacks)for(const threshold of plan.stabilityGrid.thresholds){status('parameter-stability',{model:model.id,done:grid.length,total:9,lookback,threshold});const cells=plan.panels.filter(p=>p.role==='discovery').map(p=>score(get(model,p),model,p,lookback,threshold));grid.push({lookback,threshold,gate:discoveryGate(cells,plan),cells:cells.map(({rows,...r})=>r)});}
  const stable=grid.filter(c=>c.gate.passed).length>=5;stability.push({id:model.id,stable,grid});let confirmed=true;
  for(const panel of plan.panels.filter(p=>p.role!=='discovery')){
   status('historical-confirmation',{model:model.id,panel:panel.id});
   const ctx=get(model,panel),cell=score(ctx,model,panel),benchmark=stats.compare(cell.rows,episodes(ctx,model,panel),model.id+':'+panel.id,{draws:100,alpha:plan.alpha});
   const ok=cell.metrics.count>=20&&cell.metrics.meanNetBps>0&&cell.metrics.meanDoubleCostNetBps>0&&cell.metrics.delayComplete===cell.metrics.count&&cell.metrics.meanDelayedNetBps>0&&benchmark.available&&benchmark.excessInterval.lower>0;
   confirmation.push({id:model.id,panel:panel.id,ok,metrics:cell.metrics,benchmark});confirmed=confirmed&&ok;
  }
  if(stable&&confirmed)eligible.push(model);
  for(const key of [...contexts.keys()])if(key.startsWith(model.timeframe+':'))contexts.delete(key);
 }
 once(path.join(DIR,'stability-confirmation.json'),{stability,confirmation,eligible});
 const exits=[];for(const model of eligible)for(const panel of plan.panels)for(const policy of plan.exits)for(const stress of parent.stresses){status('conditional-exit-comparison',{model:model.id,panel:panel.id,policy:policy.id,stress:stress.id});const r=exitTest(model,panel,stress,policy,parent,input.execution);once(path.join(DIR,`exit-${model.id}-${panel.id}-${policy.id}-${stress.id}.json`),r);const {tradeList,...summary}=r;exits.push(summary);}
 verify(plan);const report={at:new Date().toISOString(),symbol:'BTCUSDT',paperOnly:true,validation:'REUSED_DEVELOPMENT_ONLY',discoveryCells:discovery.length,gates,selected:selected.map(x=>x.model.id),stability,confirmation,eligible:eligible.map(m=>m.id),exits,exitComparison:eligible.length?'COMPLETED_EXPLORATORY_ONLY':'SKIPPED_NO_STABLE_CONFIRMED_OPPORTUNITY',reservedHoldoutConsumed:false,freshValidationStarted:false,
  review:eligible.length?'FREEZE_CANDIDATE_THEN_REVIEW_FRESH_VALIDATION':'NO_QUALIFYING_OPPORTUNITY',note:'Confirmation was not used in model ranking; all historical panels have prior research exposure and are not independent validation. No new live-data strategy worker started.'};
 once(path.join(DIR,'fresh-assessment-proposal.json'),{at:report.at,paperOnly:true,status:eligible.length?'REVIEW_REQUIRED_NOT_STARTED':'BLOCKED_NO_QUALIFYING_OPPORTUNITY',eligible:report.eligible,earliestStart:new Date((Math.floor(Date.now()/86400000)+1)*86400000).toISOString(),requirements:['Select and freeze one complete entry/exit configuration without using future data.','Declare future window, costs, minimum 100 trades and independent time blocks before assessment.','Count all historical searches and report selection bias.','No automatic promotion or reserved final-holdout access.'],note:'Proposal only; no live-data strategy assessment launched.'});
 once(path.join(DIR,'report.json'),report);status('complete',{done:216,total:216,selected:report.selected,eligible:report.eligible,review:report.review});console.log(JSON.stringify({directory:DIR,selected:report.selected,eligible:report.eligible,exitComparison:report.exitComparison,gates:gates.filter(g=>g.passed)}));
}
if(require.main===module){try{if(process.argv.length>2)throw Error('Panel study accepts no reserved-stage options');main();}catch(e){if(fs.existsSync(DIR)&&!fs.existsSync(path.join(DIR,'report.json')))status('failed',{error:e.message});console.error(e.stack);process.exitCode=1;}}
module.exports={panels,enrich,entry,models,discoveryGate,select,exitTest,prepare,verify,main,DIR};
