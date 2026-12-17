const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
function conditions(b,a,frame,i,family,strict){
  const c=b.priceAction,bull=b.hourClose>b.hourEma50&&b.hourEma50>b.hourEma100,bear=b.hourClose<b.hourEma100&&b.hourEma50<b.hourEma100;
  const result={context:family==='trend'?bull:!bear,
    candle:c.bullishEngulfing||c.hammer||(b.close>b.open&&c.bodyFraction>=.5&&c.closeLocation>=.7),
    flow:b.cmf20>=-.03&&b.obv>=b.obvMa20&&b.volume>=b.volumeMa20*(strict?1.1:.8)};
  if(family==='trend')Object.assign(result,{trend:b.ema20>b.ema50&&b.close>b.ema50,reclaim:(a.low<=a.ema20||b.low<=b.ema20)&&b.close>b.ema20,
    rsi:b.rsi14>=45&&b.rsi14<70,adx:b.adx14>=(strict?22:16),efficiency:b.efficiency20>=.15});
  if(family==='squeeze'){
    delete result.flow;result.candle=c.bodyFraction>=(strict?.65:.5)&&c.closeLocation>=.75;
    Object.assign(result,{recentSqueeze:frame.slice(Math.max(0,i-8),i).some(x=>x.squeezeOn),breakout:b.close>b.priorHigh20&&b.close>b.bbUpper&&b.close>b.ema50,
      volume:b.volume>=b.volumeMa20*(strict?1.5:1.2),adxRising:b.adx14>a.adx14,positiveMomentum:b.macdHistogram>0});
  }
  if(family==='sweep')Object.assign(result,{sweep:b.priorLow20!==null&&b.low<b.priorLow20&&b.close>b.priorLow20,
    belowVwap:b.close<b.sessionVwap,rangeRegime:b.adx14<=(strict?23:28)&&b.choppiness14>=45,closeLocation:c.closeLocation>=.65,divergence:!strict||!!b.regularBullDivergence});
  if(family==='divergence')Object.assign(result,{divergence:!!b.regularBullDivergence||(bull&&!!b.hiddenBullDivergence),reclaim:b.close>b.ema9,rsi:b.rsi14>a.rsi14&&b.rsi14<65});
  return result;
}
function audit(timeframe,dir){
  const engine=path.join(dir,'engine'),cli=require(path.join(engine,'cli/research_btc_protocol'));
  const p=require(path.join(engine,'core/research/btcProtocol')),tactics=require(path.join(engine,'core/strategies/btc15m'));
  const backtest=require(path.join(engine,'core/backtest'));
  const old=process.cwd();process.chdir(engine);
  try{
    const dataset=cli.loadDataset(dir),dev=cli.readStage(dir,'development'),w=dataset.manifest.windows;
    const chosen=[...new Set(dev.grid.map(c=>c.strategy))].map(strategy=>dev.trials.filter(t=>t.from===w.developmentStart&&t.to===w.validationStart&&dev.grid.find(c=>c.id===t.id)?.strategy===strategy)
      .sort((a,b)=>(b.metrics.returnPct-b.metrics.drawdownPct)-(a.metrics.returnPct-a.metrics.drawdownPct))[0]);
    const rows=[];
    for(const trial of chosen){
      const candidate=dev.grid.find(c=>c.id===trial.id),params={...candidate.params,strictResearch:true,shortMode:false,reversionDirection:'long',accountEquity:10000,riskPct:p.POLICY.riskPct,
        maxPositionPct:100,maxNotional:10000,fillModel:'next-open',feePct:p.POLICY.feePct,slippagePct:p.POLICY.slippagePct};
      const bars=dataset.signals.filter(b=>b.time>=w.developmentStart-p.POLICY.warmupSeconds&&b.time<w.validationStart);
      const lower=dataset.execution.filter(b=>b.time>=bars[0].time&&b.time<w.validationStart);
      const entry=tactics.entry;let evaluated=0,passed=0;const families={};
      tactics.entry=(frame,i,state,input)=>{
        if(frame[i].time>=w.developmentStart){
          const b=frame[i],family=candidate.strategy.includes('Trend')?'trend':candidate.strategy.includes('Squeeze')?'squeeze':candidate.strategy.includes('Sweep')?'sweep':candidate.strategy.includes('Divergence')?'divergence':b.adx14>=22&&b.efficiency20>=.2?'trend':b.choppiness14>=48?'sweep':'divergence';
          const gates=conditions(b,frame[i-1],frame,i,family,input.setupProfile==='selective');
          const f=families[family]||(families[family]={evaluated:0,pass:{},soleBlocker:{},allPassed:0});f.evaluated++;
          for(const [key,value]of Object.entries(gates))if(value)f.pass[key]=(f.pass[key]||0)+1;
          const failed=Object.keys(gates).filter(key=>!gates[key]);if(!failed.length)f.allPassed++;if(failed.length===1)f.soleBlocker[failed[0]]=(f.soleBlocker[failed[0]]||0)+1;
          evaluated++;
        }
        const result=entry(frame,i,state,input);if(result.passed)passed++;return result;
      };
      let result;
      try{result=backtest.runBacktestOnCandles({source:'bybit_spot',symbol:'BTCUSDT',strategy:candidate.strategy,interval:timeframe,executionInterval:'5m',candles:bars,executionCandles:lower,tradeStartTime:w.developmentStart,params});}
      finally{tactics.entry=entry;}
      const trades=result.tradeList,exits={};
      for(const t of trades){const e=exits[t.exitReason]||(exits[t.exitReason]={trades:0,gross:0,fees:0,slippage:0,net:0,costDominated:0,meanHoldBars:0,meanMfeR:0});
        e.trades++;e.gross+=t.grossPnl;e.fees+=t.feePaid;e.slippage+=t.slippagePaid;e.net+=t.netPnl;e.costDominated+=Number(t.grossPnl>0&&t.netPnl<=0);
        e.meanHoldBars+=t.barsHeld;e.meanMfeR+=(t.bestClose-t.entryPrice)/t.initialStopDistance;}
      for(const e of Object.values(exits)){e.meanHoldBars/=e.trades;e.meanMfeR/=e.trades;}
      const total=trades.reduce((s,t)=>({gross:s.gross+t.grossPnl,fees:s.fees+t.feePaid,slippage:s.slippage+t.slippagePaid,net:s.net+t.netPnl}),{gross:0,fees:0,slippage:0,net:0});
      if(Math.abs(total.gross-total.fees-total.slippage-total.net)>.05)throw new Error('Cost reconciliation failed.');
      rows.push({candidate,baseline:trial.metrics,evaluated,passed,families,total,exits});
    }
    return {timeframe,scope:'BTCUSDT spot; development only',manifest:p.hash(dataset.manifest),from:w.developmentStart,to:w.validationStart,rows,paperOnly:true};
  }finally{process.chdir(old);}
}
if(require.main===module){const tf=process.argv[2],dir=path.resolve(process.argv[3]),output=path.resolve(process.argv[4]);if(!['1h','4h'].includes(tf))throw new Error('BTC 1h/4h only.');const report=audit(tf,dir);fs.writeFileSync(output,JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({output,rows:report.rows.map(r=>({name:r.candidate.strategy,trades:r.baseline.trades,total:r.total,families:r.families,exits:r.exits}))}));}
module.exports={conditions,audit};
