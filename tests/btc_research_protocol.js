const assert=require('assert');
const fs=require('fs');
const path=require('path');
const p=require('../core/research/btcProtocol');
const backtest=require('../core/backtest');
const hooks=require('../core/backtest/regimeTrend').testHooks;
const artifacts=require('../cli/research_btc_protocol');

const start=1696118400;
const lower=Array.from({length:1800},(_,i)=>{const close=30000+i*0.8+Math.sin(i/15)*100;return {time:start+i*300,open:close-1,high:close+20,low:close-20,close,volume:100};});
const signals=p.aggregate(lower,900);
assert(p.validateBars(lower,300,start,start+lower.length*300));
assert.throws(()=>p.validateBars(lower.slice(1),300,start,start+lower.length*300),/Insufficient/);
assert.throws(()=>p.validateBars([...lower.slice(1),lower[0]],300,start,start+lower.length*300),/unsorted/);
assert.throws(()=>p.split(start,start+100*86400),/INSUFFICIENT_EVIDENCE/);
assert.throws(()=>p.freeze(lower,signals,{from:start,to:start+lower.length*300,asOf:start}),/future/);
const mismatched=signals.map((b,i)=>i===10?{...b,close:b.close+100,high:b.high+100}:b);
assert.throws(()=>p.freeze(lower,mismatched,{from:start,to:start+lower.length*300,asOf:start+lower.length*300}),/disagree/);
assert.strictEqual(p.candidates().length,20);
assert(p.candidates().every(c=>c.params.shortMode===false&&c.params.reversionDirection==='long'));
const base={source:'bybit_spot',symbol:'BTCUSDT',strategy:'PullbackReclaimV2',interval:'15m',executionInterval:'5m',
  customEntry:(frame,index)=>({passed:index===301||index===598,side:'long',blockers:[]}),
  candles:signals,executionCandles:lower,regimeCandles:[],tradeStartTime:signals[300].time,
  params:{strictResearch:true,regimeMode:'noRegime',riskPct:0.0025,maxPositionPct:100,maxNotional:10000,feePct:0.1,slippagePct:0.02,
    fillModel:'next-open',shortMode:false,reversionDirection:'long',atrMultiplier:2.5}};
const result=backtest.runBacktestOnCandles(base);
assert(result.tradeList.length>0,'fixture must exercise actual fills');
assert(result.equityCurve.every(x=>Number.isFinite(x.equity)&&x.equity>0));
assert(Math.abs(result.equityCurve.at(-1).equity-(10000+result.tradeList.reduce((s,t)=>s+t.netPnl,0)))<0.02);
assert(result.tradeList.every(t=>t.entrySignalTime>=base.tradeStartTime&&t.entryFillTime>t.entrySignalTime));
assert(result.tradeList.every(t=>t.notional+t.feePaid/2<=10000.1),'cash exposure must include entry costs');
const delayed=backtest.runBacktestOnCandles({...base,params:{...base.params,entryDelayBars:1}});
assert(delayed.tradeList.every(t=>t.entryFillTime>=t.entrySignalTime+1800));
assert.throws(()=>backtest.runBacktestOnCandles({...base,executionCandles:lower.slice(1)}),/coverage/);
assert.throws(()=>backtest.runBacktestOnCandles({...base,executionCandles:lower.filter((_,i)=>i!==1000)}),/coverage/);
assert.throws(()=>backtest.runBacktestOnCandles({...base,executionCandles:[]}),/real lower/);
assert.throws(()=>backtest.runBacktestOnCandles({...base,params:{...base.params,riskPct:0.03}}),/risk\/exposure/);
assert.throws(()=>backtest.runBacktestOnCandles({...base,params:{...base.params,shortMode:true}}),/long-only/);
assert.throws(()=>backtest.runBacktestOnCandles({...base,incremental:true}),/paper checkpoints/);
assert.strictEqual(hooks.exitBasePrice({open:100},110,'long',{strictResearch:true,fillModel:'next-open'},'take-profit'),110);
assert.strictEqual(hooks.exitBasePrice({open:80},90,'long',{strictResearch:true,fillModel:'next-open'},'stop'),80);
assert.throws(()=>backtest.runBacktestOnCandles({...base,executionCandles:[lower[0],...lower]}),/duplicate/);

// Both a stop and a target inside one OHLC bar must resolve stop-first.
const state={cash:9990,peak:10000,trades:[],totalFees:10,totalSlippage:0,grossPnl:0,dailyRealizedPnl:{},
  position:{side:'long',entryPrice:100,entryFillPrice:100,entryBasePrice:100,entryFee:10,entrySlippage:0,entryFillTime:1000,
    entryTime:1000,entryIndex:0,entrySignalIndex:0,entrySignalTime:700,entrySignalPrice:100,size:10,notional:1000,
    trailingStop:90,takeProfit:110,lastExecutionCheckTime:700}};
const bothBar={time:1000,open:100,high:120,low:80,close:100};
hooks.closeOnExecutionCandle(state,[bothBar],0,{accountEquity:10000,takerFeePct:0.1,slippagePct:0,fillModel:'next-open',cooldownBars:0},
  {active:true,interval:'5m',signalInterval:'15m',candles:[bothBar],diagnostics:{exitsOnExecutionCandles:0,softExitsOnExecutionCandles:0}},1000);
assert.strictEqual(state.trades[0].exitPrice,90);

// Check temporal boundaries with a fast spy instead of thousands of engine runs.
const w=p.split(start,start+(1090*86400)+400*900);
const dataset={manifest:{windows:w},signals:[],execution:[]};
const calls=[];
function fake(data,candidate,from,to) {
  calls.push({id:candidate.id,from,to});
  const pnl=Array.from({length:40},(_,i)=>({time:from+(i+1)*Math.floor((to-from)/41),value:10}));
  return {returnPct:4,trades:40,profitFactor:2,drawdownPct:2,pnl,grossWins:400,maximumWinner:10};
}
const dev=p.develop(dataset,fake);
assert(calls.every(c=>c.to<=w.validationStart),'development must not evaluate validation or holdout');
for(const win of dev.windows) {
  assert(dev.trials.some(t=>t.to===win.from),'each OOS window follows training');
  assert(win.to<=w.validationStart);
}
assert.strictEqual(dev.windows.length,4);
assert.strictEqual(dev.trials.length,100);
assert(dev.gate.pass);
calls.length=0;
const validation=p.evaluate(dataset,dev,'validation',fake);
assert(calls.every(c=>c.from>=w.validationStart&&c.to<=w.holdoutStart));
assert(validation.gate.pass);
assert.strictEqual(validation.developmentHash,p.hash(dev));
assert.throws(()=>p.evaluate(dataset,{...dev,candidate:null},'holdout',fake),/eligible/);
const bad=JSON.parse(JSON.stringify(dev));bad.dataset='changed';
assert.throws(()=>p.evaluate(dataset,bad,'validation',fake),/dataset/);
const summary=p.summarize(dev.windows),uncertainty=p.bootstrap(dev.windows);
assert.strictEqual(summary.trades,160);
assert(Math.abs(summary.returnPct-16)<1e-9);
assert.deepStrictEqual(uncertainty,p.bootstrap(dev.windows));
assert(p.gates({...summary,trades:1},uncertainty).failures.includes('insufficient_trades'));

const root=path.resolve('reports/ui-checks');fs.mkdirSync(root,{recursive:true});
const dir=fs.mkdtempSync(path.join(root,'btc-protocol-'));
try {
  const file=path.join(dir,'once.json');p.writeOnce(file,{ok:true});assert.throws(()=>p.writeOnce(file,{ok:false}),/EEXIST/);
  artifacts.saveStage(dir,'development',dev);
  assert.deepStrictEqual(artifacts.readStage(dir,'development'),dev);
  fs.writeFileSync(path.join(dir,'development.json'),JSON.stringify({...dev,status:'forged'}));
  assert.throws(()=>artifacts.readStage(dir,'development'),/receipt/);
}
finally { assert(dir.startsWith(root+path.sep));fs.rmSync(dir,{recursive:true}); }
console.log(JSON.stringify({ok:true,engineTrades:result.tradeList.length,developmentWindows:dev.windows.length,loggedTrials:dev.trials.length,gate:dev.gate}));
