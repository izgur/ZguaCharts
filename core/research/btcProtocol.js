const fs = require('fs');
const crypto = require('crypto');
const backtest = require('../backtest');

const VERSION = 'btc-spot-v1';
const DAY = 86400;
const WARMUP = 400 * 900;
const POLICY = Object.freeze({version: VERSION, symbol: 'BTCUSDT', source: 'bybit_spot', instrument: 'spot',
  signalSeconds: 900, executionSeconds: 300, developmentDays: 730, validationDays: 180, holdoutDays: 180,
  trainDays: 365, testDays: 90, warmupSeconds: WARMUP, feePct: 0.1, slippagePct: 0.02,
  riskPct: 0.0025, maxDrawdownPct: 15, minTrades: 100, minProfitFactor: 1.2,
  maxProfitConcentration: 0.5, paperDays: 84, paperMinTrades: 30});
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

function validateBars(bars, step, from, to) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from % step || to % step || to <= from) throw new Error('Aligned UTC [from,to) boundaries required.');
  if (bars.length !== (to-from)/step) throw new Error('Insufficient history or missing candles; refusing shorter period.');
  bars.forEach((b,i) => {
    if (b.time !== from+i*step) throw new Error('Duplicate, unsorted, or missing candle.');
    if (!['open','high','low','close','volume'].every(k=>Number.isFinite(b[k])) ||
      Math.min(b.open,b.low,b.close) <= 0 || b.volume < 0 || b.high < Math.max(b.open,b.close,b.low) || b.low > Math.min(b.open,b.close)) throw new Error('Invalid OHLCV.');
  });
  return true;
}

function aggregate(bars, step) {
  const output=[];
  for(let i=0;i<bars.length;i+=step/300) {
    const group=bars.slice(i,i+step/300);
    if(group.length!==step/300 || group[0].time%step) throw new Error('Incomplete aggregated candle.');
    output.push({time:group[0].time,open:group[0].open,high:Math.max(...group.map(x=>x.high)),
      low:Math.min(...group.map(x=>x.low)),close:group.at(-1).close,volume:group.reduce((s,x)=>s+x.volume,0)});
  }
  return output;
}

function split(from, to) {
  const required=(POLICY.developmentDays+POLICY.validationDays+POLICY.holdoutDays)*DAY;
  if(to-from < required+WARMUP) throw new Error('INSUFFICIENT_EVIDENCE: need 1090 scored days plus warmup of complete 5m history.');
  const developmentStart=to-required, validationStart=to-(POLICY.validationDays+POLICY.holdoutDays)*DAY;
  return {warmupStart:from,developmentStart,validationStart,holdoutStart:to-POLICY.holdoutDays*DAY,end:to};
}

function freeze(bars, venueBars, {from,to,asOf,codeHash}) {
  if(to>asOf) throw new Error('Dataset includes unfinished/future candles.');
  validateBars(bars,300,from,to);
  const signals=aggregate(bars,900);
  validateBars(venueBars,900,from,to);
  signals.forEach((bar,i)=> {
    if(['open','high','low','close'].some(k=>Math.abs(bar[k]-venueBars[i][k])>Math.max(1e-8,Math.abs(bar[k])*1e-8))) throw new Error('Venue 15m bars disagree with aggregated 5m history.');
  });
  const windows=split(from,to);
  const manifest={policy:POLICY,windows,from,to,asOf,codeHash,executionHash:hash(bars),signalHash:hash(signals),venueHash:hash(venueBars),
    coverage:{execution:bars.length,signal:signals.length,missing:0},paperOnly:true};
  return {manifest,execution:bars,signals,venue:venueBars};
}

function verify(dataset, codeHash) {
  const m=dataset.manifest;
  if(hash(m.policy)!==hash(POLICY) || (codeHash && m.codeHash!==codeHash)) throw new Error('Research policy/code changed; new experiment required.');
  validateBars(dataset.execution,300,m.from,m.to);
  validateBars(dataset.signals,900,m.from,m.to);
  validateBars(dataset.venue,900,m.from,m.to);
  if(hash(m.windows)!==hash(split(m.from,m.to)) || m.to>m.asOf || hash(aggregate(dataset.execution,900))!==m.signalHash) throw new Error('Frozen boundaries/aggregation are inconsistent.');
  if(hash(dataset.execution)!==m.executionHash || hash(dataset.signals)!==m.signalHash || hash(dataset.venue)!==m.venueHash) throw new Error('Frozen dataset hash mismatch.');
  return true;
}

function candidates() {
  return require('../strategies/btc15m').candidates();
}

function simulate(dataset,candidate,from,to,stress={}) {
  const bars=dataset.signals.filter(b=>b.time>=from-WARMUP && b.time<to);
  const lower=dataset.execution.filter(b=>b.time>=bars[0]?.time && b.time<to);
  if(!bars.length || bars[0].time>from-WARMUP) throw new Error('Warmup history unavailable.');
  const result=backtest.runBacktestOnCandles({source:POLICY.source,symbol:'BTCUSDT',strategy:candidate.strategy,interval:'15m',executionInterval:'5m',
    candles:bars,executionCandles:lower,regimeCandles:[],tradeStartTime:from,
    params:{...candidate.params,strictResearch:true,shortMode:false,reversionDirection:'long',accountEquity:10000,riskPct:POLICY.riskPct,
      maxPositionPct:100,maxNotional:10000,fillModel:'next-open',feePct:POLICY.feePct*(stress.fees||1),
      slippagePct:POLICY.slippagePct*(stress.slippage||1),entryDelayBars:stress.delay||0}});
  const trades=result.tradeList;
  const reconciled=10000+trades.reduce((s,t)=>s+t.netPnl,0);
  if(Math.abs(reconciled-result.equityCurve.at(-1).equity)>0.02 || trades.some(t=>t.entrySignalTime<from || t.entryFillTime<=t.entrySignalTime || t.exitFillTime<t.entryFillTime)) throw new Error('Accounting or chronology invariant failed.');
  const curve=[...result.equityCurve,...result.researchRiskCurve].filter(p=>p.time>=from).sort((a,b)=>a.time-b.time);
  let peak=10000,dd=0;
  curve.forEach(p=>{if(!(p.equity>0))throw new Error('Insolvent trial.');peak=Math.max(peak,p.equity);dd=Math.max(dd,100*(peak-p.equity)/peak);});
  const wins=trades.reduce((s,t)=>s+Math.max(0,t.netPnl),0),losses=trades.reduce((s,t)=>s+Math.max(0,-t.netPnl),0);
  return {returnPct:(reconciled/10000-1)*100,profitFactor:losses?wins/losses:wins?999:0,drawdownPct:dd,trades:trades.length,
    pnl:trades.map(t=>({time:t.exitFillTime,value:t.netPnl})),maximumWinner:Math.max(0,...trades.map(t=>t.netPnl)),grossWins:wins,
    blockers:result.diagnostics?.blockerCounts,exitReasons:trades.reduce((a,t)=>(a[t.exitReason]=(a[t.exitReason]||0)+1,a),{})};
}

function benchmark(dataset,from,to) {
  const bars=dataset.signals.filter(b=>b.time>=from&&b.time<to),cost=(POLICY.feePct+POLICY.slippagePct)/100;
  return {cashReturnPct:0,buyHoldReturnPct:bars.length?(bars.at(-1).close*(1-cost)/(bars[0].open*(1+cost))-1)*100:null,
    note:'100% exposure buy-and-hold, not risk-matched to the strategy; modeled entry/exit costs included.'};
}

const median=values=>{const a=values.slice().sort((a,b)=>a-b);return a.length?a[Math.floor(a.length/2)]:0;};
function choose(trials,grid) {
  // Only training metrics; reward broad neighboring plateaus, never peak return.
  return trials.map(t=> {
    const c=grid.find(c=>c.id===t.id);
    const near=trials.filter(n=>{const q=grid.find(c=>c.id===n.id);return q.strategy===c.strategy && Math.abs(q.atrMultiplier-c.atrMultiplier)<=0.5 && Math.abs(q.variant-c.variant)<=1;});
    return {...t,plateau:median(near.map(x=>x.metrics.returnPct-Math.max(0,x.metrics.drawdownPct-10)*2)),
      acceptable:t.metrics.trades>=20 && t.metrics.returnPct>0 && t.metrics.profitFactor>=1.1 && t.metrics.drawdownPct<=15};
  }).filter(t=>t.acceptable && t.plateau>0).sort((a,b)=>b.plateau-a.plateau||a.id.localeCompare(b.id))[0] || null;
}

function summarize(windows) {
  const pnl=windows.flatMap(w=>w.metrics.pnl),wins=pnl.reduce((s,x)=>s+Math.max(0,x.value),0),losses=pnl.reduce((s,x)=>s+Math.max(0,-x.value),0);
  let capital=10000,peak=capital,dd=0;
  windows.forEach(w=>{w.metrics.pnl.forEach(x=>{capital+=x.value;peak=Math.max(peak,capital);dd=Math.max(dd,100*(peak-capital)/peak);});});
  return {returnPct:(capital/10000-1)*100,trades:pnl.length,profitFactor:losses?wins/losses:wins?999:0,
    drawdownPct:Math.max(dd,...windows.map(w=>w.metrics.drawdownPct),0),medianWindowReturn:median(windows.map(w=>w.metrics.returnPct)),
    concentration:wins?Math.max(0,...windows.map(w=>w.metrics.grossWins),...pnl.map(x=>Math.max(0,x.value)))/wins:1,
    accounting:'Fixed 10000 starting capital per window; PnL added, not fictitiously compounded.'};
}

function bootstrap(windows) {
  // Deterministic week-block bootstrap preserves clusters; no IID trade resampling.
  const weeks=new Map();
  windows.forEach(w=>w.metrics.pnl.forEach(x=>{const week=Math.floor(x.time/(7*DAY));weeks.set(week,(weeks.get(week)||0)+x.value);}));
  if(!weeks.size)return {blocks:0,p05:null,p95:null};
  const blocks=[];
  for(let w=Math.floor(Math.min(...windows.map(x=>x.from))/(7*DAY));w<=Math.floor((Math.max(...windows.map(x=>x.to))-1)/(7*DAY));w++)blocks.push(weeks.get(w)||0);
  let seed=1234567;
  const sample=[];
  for(let i=0;i<1000;i++){let total=0;for(let j=0;j<blocks.length;j++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;total+=blocks[seed%blocks.length];}sample.push(total/100);}
  sample.sort((a,b)=>a-b);
  return {blocks:blocks.length,p05:sample[50],p95:sample[949],unit:'percent of initial equity; descriptive uncertainty, not a guarantee'};
}

function gates(summary,uncertainty) {
  const failures=[];
  if(summary.returnPct<=0)failures.push('nonpositive_net_return');
  if(summary.trades<POLICY.minTrades)failures.push('insufficient_trades');
  if(summary.profitFactor<POLICY.minProfitFactor)failures.push('low_profit_factor');
  if(summary.drawdownPct>POLICY.maxDrawdownPct)failures.push('excessive_drawdown');
  if(summary.medianWindowReturn<=0)failures.push('weak_median_window');
  if(summary.concentration>POLICY.maxProfitConcentration)failures.push('concentrated_profit');
  if(uncertainty.p05===null || uncertainty.p05<=0)failures.push('uncertain_edge');
  return {pass:failures.length===0,failures};
}

function develop(dataset,run=simulate,onTrial=()=>{}) {
  const grid=candidates(),trials=[],windows=[],w=dataset.manifest.windows;
  for(let from=w.developmentStart+POLICY.trainDays*DAY;from+POLICY.testDays*DAY<=w.validationStart;from+=POLICY.testDays*DAY) {
    const trainStart=from-POLICY.trainDays*DAY;
    const fitted=grid.map(c=>{const trial={id:c.id,from:trainStart,to:from,metrics:run(dataset,c,trainStart,from)};onTrial(trial,'training');return trial;});
    trials.push(...fitted);
    const selected=choose(fitted,grid);
    windows.push({from,to:from+POLICY.testDays*DAY,candidate:selected?.id||null,
      metrics:selected?run(dataset,grid.find(c=>c.id===selected.id),from,from+POLICY.testDays*DAY):{returnPct:0,trades:0,profitFactor:0,drawdownPct:0,pnl:[],grossWins:0}});
  }
  const summary=summarize(windows),uncertainty=bootstrap(windows),gate=gates(summary,uncertainty);
  // Fit the frozen final candidate on development only, never validation/holdout.
  const finalTrials=grid.map(c=>{const trial={id:c.id,from:w.developmentStart,to:w.validationStart,metrics:run(dataset,c,w.developmentStart,w.validationStart)};onTrial(trial,'final_development_fit');return trial;});
  trials.push(...finalTrials);
  const final=choose(finalTrials,grid);
  return {version:VERSION,dataset:hash(dataset.manifest),policy:POLICY,grid,trials,windows,summary,uncertainty,gate,
    benchmarks:windows.map(w=>({from:w.from,to:w.to,...benchmark(dataset,w.from,w.to)})),
    candidate:gate.pass&&final?grid.find(c=>c.id===final.id):null,status:gate.pass&&final?'VALIDATION_ELIGIBLE':'REJECTED',paperOnly:true};
}

function evaluate(dataset,development,phase,run=simulate) {
  if(!['validation','holdout'].includes(phase))throw new Error('Unknown reserved phase.');
  const w=dataset.manifest.windows;
  if(!development.candidate || !development.gate.pass || development.dataset!==hash(dataset.manifest))throw new Error('No eligible frozen candidate for this dataset.');
  const from=phase==='validation'?w.validationStart:w.holdoutStart,to=phase==='validation'?w.holdoutStart:w.end;
  const windows=[];
  for(let start=from;start<to;start+=90*DAY) windows.push({from:start,to:Math.min(to,start+90*DAY),metrics:run(dataset,development.candidate,start,Math.min(to,start+90*DAY))});
  const summary=summarize(windows),uncertainty=bootstrap(windows);
  // Concentration across just two validation windows is not a useful discriminator;
  // include development OOS windows when applying aggregate concentration/trade gates.
  const combined=summarize([...development.windows,...windows]);
  const combinedUncertainty=bootstrap([...development.windows,...windows]);
  const gate=gates(combined,combinedUncertainty);
  if(summary.trades<30 || summary.returnPct<=0 || summary.profitFactor<POLICY.minProfitFactor || summary.drawdownPct>15 || summary.medianWindowReturn<=0) {
    gate.pass=false;gate.failures.push('independent_period_failed');
  }
  const stress=[{fees:2,slippage:2},{delay:1}].map(s=>({scenario:s,metrics:run(dataset,development.candidate,from,to,s)}));
  if(stress.some(s=>s.metrics.returnPct<=0 || s.metrics.drawdownPct>15)){gate.pass=false;gate.failures.push('cost_or_delay_stress_failed');}
  return {phase,candidate:development.candidate,developmentHash:hash(development),summary,uncertainty,combined,gate,stress,
    status:gate.pass?(phase==='validation'?'HOLDOUT_ELIGIBLE':'FORWARD_PAPER_ELIGIBLE'):'REJECTED',paperOnly:true};
}

function writeOnce(file,value) { fs.writeFileSync(file,JSON.stringify(value,null,2),{flag:'wx'}); }
module.exports={POLICY,hash,validateBars,aggregate,split,freeze,verify,candidates,simulate,choose,summarize,bootstrap,gates,develop,evaluate,writeOnce,benchmark};
