const fs=require('fs'),path=require('path');
function aggregate(rows,seconds){
 const n=seconds/300,out=[];if(!Number.isInteger(n)||n<1||rows.length%n)throw Error('Incomplete signal aggregation');
 for(let i=0;i<rows.length;i+=n){const group=rows.slice(i,i+n);if(group[0].time%seconds)throw Error('Unaligned signal candle');out.push({time:group[0].time,open:group[0].open,high:Math.max(...group.map(b=>b.high)),low:Math.min(...group.map(b=>b.low)),close:group.at(-1).close,volume:group.reduce((s,b)=>s+b.volume,0)});}return out;
}
function atrMap(bars){
 let prior=null,atr=null;return new Map(bars.map(b=>{const tr=prior===null?b.high-b.low:Math.max(b.high-b.low,Math.abs(b.high-prior),Math.abs(b.low-prior));atr=atr===null?tr:atr+(tr-atr)*2/15;prior=b.close;return [b.time,atr];}));
}
function closeEnough(actual,expected,tolerance,label){if(!Number.isFinite(actual)||!Number.isFinite(expected)||Math.abs(actual-expected)>tolerance)throw Error(`${label}: actual=${actual}, expected=${expected}`);}
function auditCell(cell,job,plan,execution,warmupSeconds){
 const seconds=job.seconds,stress=plan.stresses.find(s=>s.id===cell.stress),fee=plan.feePct*stress.cost/100,slip=plan.slippagePct*stress.cost/100;
 const rows=execution.filter(b=>b.time>=cell.from-warmupSeconds&&b.time<cell.to),signals=aggregate(rows,seconds),atr=atrMap(signals),signalMap=new Map(signals.map(b=>[b.time,b])),byTime=new Map(rows.map(b=>[b.time,b]));
 let cash=10000;const examples=[];
 for(const t of cell.tradeList){
  const entry=byTime.get(t.entryFillTime),exit=byTime.get(t.exitFillTime);if(!entry||!exit)throw Error('Fill missing from real execution history');
  if(t.entryFillTime!==t.entrySignalTime+(1+stress.delay)*seconds||t.exitFillTime<t.entryFillTime)throw Error('Wrong next-open timing');
  const entryPrice=entry.open*(1+slip),distance=atr.get(t.entrySignalTime)*job.candidate.params.initialStopAtrMultiplier;
  const qty=Math.min(cash*plan.riskPct/distance,cash/entryPrice,10000/entryPrice,cash/(entryPrice*(1+fee)));
  closeEnough(t.size,qty,2e-7,'cash-risk sizing');closeEnough(t.entryFillPrice,entryPrice,1e-6,'entry slippage');closeEnough(t.initialStopDistance,distance,1e-5,'EMA ATR stop distance');closeEnough(t.initialStop,entryPrice-distance,1e-5,'initial stop');
  let baseExit,kind;
  if(/trailing stop/.test(t.exitReason)){baseExit=Math.min(exit.open,t.trailingStop);kind='stop';if(!(exit.low<=t.trailingStop+1e-6))throw Error('Stop not touched');}
  else if(/take profit/.test(t.exitReason)){const target=entryPrice+distance/job.candidate.params.initialStopAtrMultiplier*job.candidate.params.takeProfitAtr;baseExit=Math.max(exit.open,target);kind='target';if(!(exit.high>=target-1e-6))throw Error('Target not touched');}
  else if(/End of data/i.test(t.exitReason)){baseExit=signalMap.get(t.exitFillTime)?.close;kind='forced_endpoint_mark_not_actionable_exit';}
  else {baseExit=exit.open;kind='next_open_soft_exit';if(t.exitFillTime!==t.exitSignalTime+seconds)throw Error('Soft exit not at next signal open');}
  const exitPrice=baseExit*(1-slip),fees=qty*(entryPrice+exitPrice)*fee,gross=qty*(baseExit-entry.open),slippage=qty*(entryPrice-entry.open+baseExit-exitPrice),net=qty*(exitPrice-entryPrice)-fees;
  closeEnough(t.exitFillPrice,exitPrice,1e-5,'exit fill');closeEnough(t.feePaid,fees,.002,'fees once per side');closeEnough(t.slippagePaid,slippage,.002,'slippage attribution');closeEnough(t.grossPnl,gross,.005,'gross PnL');closeEnough(t.netPnl,net,.005,'net PnL');
  if(qty*entryPrice*(1+fee)>cash+.001)throw Error('Spot cash exposure exceeded');
  cash+=t.netPnl;if(examples.length<2)examples.push({signal:t.entrySignalTime,entry:t.entryFillTime,exit:t.exitFillTime,kind,expected:{entryPrice,exitPrice,qty,distance,gross,fees,slippage,net},reported:t});
 }
 closeEnough(cash,10000+cell.metrics.net,.01,'account ending cash');
 return {id:cell.id,block:cell.block,stress:cell.stress,trades:cell.tradeList.length,endingCash:cash,ok:true,examples};
}
function fixture(engine,timeframe,seconds,warmup,mode){
 const p=require(path.join(engine,'core/research/btcProtocol')),bt=require(path.join(engine,'core/backtest')),tactics=require(path.join(engine,'core/strategies/btc15m'));
 const candidate=tactics.candidates().find(c=>c.atrMultiplier===3&&c.params.setupProfile==='selective'),start=1696118400,signalIndex=warmup,fillIndex=(signalIndex+1)*seconds/300;
 const execution=Array.from({length:(warmup+6)*seconds/300},(_,i)=>({time:start+i*300,open:100,high:102,low:98,close:100,volume:100}));
 const base=mode==='gap-stop'?80:100,stopRaw=100*1.0002-12,targetRaw=100*1.0002+30;
 const event=mode==='entry-bar-stop'?fillIndex:fillIndex+1;
 execution[event]={...execution[event],open:base,low:70,high:mode==='both-touched'?140:102,close:base};
 const result=bt.runBacktestOnCandles({source:'bybit_spot',symbol:'BTCUSDT',strategy:candidate.strategy,interval:timeframe,executionInterval:'5m',candles:p.aggregate(execution,seconds),executionCandles:execution,tradeStartTime:start+signalIndex*seconds,
  customEntry:(frame,i)=>({passed:i===signalIndex,side:'long',blockers:[]}),params:{...candidate.params,strictResearch:true,shortMode:false,accountEquity:10000,riskPct:.0025,maxPositionPct:100,maxNotional:10000,feePct:.1,slippagePct:.02,fillModel:'next-open'}});
 if(result.tradeList.length!==1)throw Error('Synthetic fixture must make exactly one trade');
 const t=result.tradeList[0],entryBase=mode==='entry-bar-stop'?base:100,entry=entryBase*1.0002,qty=25/12,rawExit=Math.min(base,entry-12),exit=rawExit*.9998,fees=qty*(entry+exit)*.001,net=qty*(exit-entry)-fees;
 closeEnough(t.initialStopDistance,12,1e-6,'constant-range ATR');closeEnough(t.entryFillPrice,entry,1e-6,'fixture entry');closeEnough(t.exitFillPrice,exit,1e-6,'fixture stop first');closeEnough(t.netPnl,net,.001,'fixture cash');
 if(!/stop/.test(t.exitReason)||t.exitFillTime!==execution[event].time)throw Error('Stop precedence or entry-bar protection failed');
 return {timeframe,mode,ok:true,entryBase,stopRaw,targetRaw,expected:{entry,exit,qty,fees,net},reported:t};
}
module.exports={aggregate,atrMap,closeEnough,auditCell,fixture};
