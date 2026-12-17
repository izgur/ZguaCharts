const assert=require('node:assert/strict');
const fs=require('fs');
const path=require('path');
const lab=require('../scripts/btc_exit_lab');
const original=require('../cli/research_btc_protocol'),before=original.codeHash();
for(const tf of ['15m','1h','4h'])lab.build(tf);
const engine=require(path.join(lab.DIR,'15m/engine/core/backtest/regimeTrend')),h=engine.testHooks;
function state(){const position={side:'long',entryPrice:100,entryBasePrice:100,entryFillPrice:100,entryIndex:0,entrySignalIndex:0,entrySignalTime:0,entryFillTime:0,
  size:10,originalSize:10,entryFee:1,entrySlippage:0,initialStopDistance:2,trailingStop:98,bestClose:100,takeProfit:105,lastExecutionCheckTime:-300,
  researchRealized:{net:0,gross:0,fees:0,slippage:0,weightedExit:0,fills:[]}};
  return {position,cash:999,grossPnl:0,totalFees:1,totalSlippage:0,dailyRealizedPnl:{},trades:[],researchRiskCurve:[]};}
const params={researchExitMode:'staged',captureTargets:[1],captureFraction:.5,captureTrailMultiplier:1.5,takerFeePct:.1,slippagePct:.02,fillModel:'next-open',accountEquity:1000,cooldownBars:0};
let s=state();h.researchPartialProfits(s,s.position,{time:0,open:100,high:104,low:100,close:103},params);
assert.equal(s.position.size,5);assert.equal(s.position.researchRealized.fills.length,1);assert.equal(s.position.entryFee,.5);
const cash=s.cash;h.researchPartialProfits(s,s.position,{time:300,open:103,high:104,low:102,close:103},params);assert.equal(s.cash,cash);
h.closePositionAtFillRow(s,[{time:600}],{time:600,open:103,close:103},103,'test',params,{signalIndex:0,signalPrice:103,kind:'soft-execution-exit'});
assert(Math.abs(s.trades[0].netPnl-(s.cash-1000))<.001);
assert(Math.abs(s.trades[0].grossPnl-s.trades[0].feePaid-s.trades[0].slippagePaid-s.trades[0].netPnl)<.001);
const context=[{time:0,atr14:2,ema20:104}],exec=rows=>({interval:'5m',signalInterval:'1h',candles:rows,diagnostics:{exitsOnExecutionCandles:0,softExitsOnExecutionCandles:0}});
s=state();s.position.trailingStop=90;s.position.takeProfit=120;
let e=exec([{time:0,open:103,high:103.5,low:102.5,close:103},{time:300,open:103,high:103.5,low:102.5,close:103}]);
const momentum={...params,researchExitMode:'momentum'};
assert.equal(h.closeOnExecutionCandle(s,context,0,momentum,e,300),false);
assert(s.position.capturePending);assert.equal(s.trades.length,0,'Momentum must not fill on its signal close.');
e=exec([...e.candles,{time:600,open:102,high:104,low:101,close:103}]);
assert.equal(h.closeOnExecutionCandle(s,context,0,momentum,e,600),true);assert.equal(s.trades[0].exitFillTime,600);
assert(Math.abs(s.trades[0].exitFillPrice-102*(1-.02/100))<1e-7);
s=state();e=exec([{time:0,open:100,high:106,low:99,close:105}]);
assert(h.closeOnExecutionCandle(s,context,0,params,e,0));assert.equal(s.trades[0].partialExits.length,1,'Preplaced partial target must fill before the final target.');
s=state();e=exec([{time:0,open:100,high:106,low:97,close:105}]);
assert(h.closeOnExecutionCandle(s,context,0,params,e,0));assert.equal(s.trades[0].partialExits.length,0,'Stop wins when the intrabar path is ambiguous.');
assert.equal(original.codeHash(),before);
console.log('Exit lab: 50% partial sizing, idempotence, fees/cash, next-open momentum, target ordering, stop precedence and unchanged active engine passed.');
