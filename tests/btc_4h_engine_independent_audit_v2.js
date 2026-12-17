'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
function audit(engine){
 const inherited=require('./btc_plan1_v1').runAdmission(engine);
 const bt=require(path.join(engine,'core/backtest')),p=require(path.join(engine,'core/research/btcProtocol')),r=require(path.join(engine,'core/strategies/btc15m'));
 const c=r.candidates().find(c=>c.id==='Btc4hPlan1BreakoutControlV1'),start=Date.parse('2021-09-23T00:00Z')/1000,signal=600,fill=601*48;
 const execution=Array.from({length:612*48},(_,i)=>({time:start+i*300,open:100,high:102,low:98,close:100,volume:100}));
 execution[fill+1]={...execution[fill+1],high:125,low:99};
 const options={source:'bybit_spot',symbol:'BTCUSDT',strategy:c.strategy,interval:'4h',executionInterval:'5m',candles:p.aggregate(execution,14400),executionCandles:execution,regimeCandles:[],tradeStartTime:start+signal*14400,customEntry:(f,i)=>({passed:i===signal,side:'long',blockers:[]}),params:{...c.params,strictResearch:true,shortMode:false,reversionDirection:'long',accountEquity:10000,riskPct:.0025,maxPositionPct:100,maxNotional:10000,fillModel:'next-open',feePct:.1,slippagePct:.02}};
 const result=bt.runBacktestOnCandles(options),t=result.tradeList[0];assert.equal(result.tradeList.length,1);assert.match(t.exitReason,/take profit/i);
 // ATR is 4 on every closed pre-entry signal. Target is slipped entry plus 5.5 ATR.
 const qty=25/8.8,entry=100*1.0002,target=entry+22,exit=target*.9998;
 const expectedNet=qty*(exit-entry)-qty*(entry+exit)*.001;
 assert(Math.abs(t.size-qty)<1e-6);assert(Math.abs(t.netPnl-expectedNet)<.002);
 assert.equal(t.entryFillTime,start+601*14400);assert.equal(t.exitFillTime,execution[fill+1].time);
 assert(Math.abs(result.equityCurve.at(-1).equity-(10000+expectedNet))<.02);
 const zero=bt.runBacktestOnCandles({...options,params:{...options.params,feePct:0,slippagePct:0}}).tradeList[0];
 assert.equal(zero.feePaid,0);assert.equal(zero.slippagePaid,0);assert(Math.abs(zero.netPnl-qty*22)<.002);
 return {passed:true,fixtureOnly:true,inherited,independentTarget:{quantity:qty,entry,target,exit,expectedNet,observedNet:t.netPnl},checks:['closed signal next-open entry','5m target execution','independent quantity and cash ledger','zero-cost arithmetic',...inherited.checks],limitations:['Not proof that every engine path is correct.','Terminal close retains legacy last signal timestamp; duration attribution must mark endpoint exits separately.','OHLC stop-first convention is conservative modeling, not observed fills.']};
}
module.exports={audit};if(require.main===module)console.log(JSON.stringify(audit(path.resolve(__dirname,'../reports/research-campaigns/btc-plan1-4h-v1/engine'))));
