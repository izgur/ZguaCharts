const assert=require('node:assert/strict'),path=require('path');
const {summarize,screenFailures,runBlock}=require('../scripts/btc15m_entry_lab');
const trade={entrySignalTime:0,entryFillTime:900,exitFillTime:1800,netPnl:-1,grossPnl:5,feePaid:4,slippagePaid:2,exitReason:'stop'};
assert.equal(summarize([trade],[{time:1800,equity:9999}],0).net,-1);
assert.throws(()=>summarize([{...trade,entryFillTime:1}],[],0),/chronology/);
assert.throws(()=>summarize([{...trade,netPnl:3}],[],0),/reconciliation/);
assert.throws(()=>summarize([{...trade,entrySignalTime:NaN}],[],0),/chronology/);
assert.throws(()=>summarize([trade],[{time:1800,equity:NaN}],0),/equity/);
const allWins=summarize(Array.from({length:30},()=>({...trade,grossPnl:5,netPnl:3,feePaid:1,slippagePaid:1})),[{time:1800,equity:10090}],0);
assert(allWins.profitFactorUnbounded);assert.deepEqual(screenFailures(allWins),[]);
const engine=path.resolve('reports/research-campaigns/btc-exit-lab-v1/15m/engine');
const tactics=require(path.join(engine,'core/strategies/btc15m'));
const candidate=tactics.candidates().find(c=>c.strategy==='Btc15mSqueezeExpansionV1'&&c.atrMultiplier===3&&c.params.setupProfile==='selective');
const start=1696118400,execution=Array.from({length:512*3},(_,i)=>{
 const close=100+i*.002+Math.sin(i*.09)*.5;return {time:start+i*300,open:close-.02,close,high:close+.08,low:close-.08,volume:100};
});
const plan={riskPct:.0025,feePct:.1,slippagePct:.02},stress={id:'base',costMultiplier:1,delayBars:0};
for(const kind of ['control','breakout-retest','pullback-continuation']){
 const result=runBlock({id:kind,tactic:'Btc15mTest',candidate,kind,family:kind==='pullback-continuation'?'pullback':'breakout'},plan,execution,start+400*900,start+512*900,stress,engine);
 assert.equal(result.funnel.evaluatedBars,112);
 assert(result.funnel.qualifiedSetups<=result.funnel.patternOpportunities);
 assert.equal(result.tradeList.length,result.metrics.trades);
 assert.equal(result.funnel.filledEntries,result.metrics.trades);
 assert.equal(Object.values(result.byRegime).reduce((n,r)=>n+(r.evaluatedBars||0),0),112);
}
const bt=require(path.join(engine,'core/backtest')),original=bt.runBacktestOnCandles;
try{
 bt.runBacktestOnCandles=options=>original({...options,customEntry:(frame,i,state,params)=>i===420?{passed:false,side:'long',blockers:['simulatedProtectiveExit']}:options.customEntry(frame,i,state,params)});
 const result=runBlock({id:'skip-regression',tactic:'Btc15mTest',candidate,kind:'control',family:'breakout'},plan,execution,start+400*900,start+512*900,stress,engine);
 assert.equal(result.funnel.evaluatedBars,112);assert(result.funnel.engineSkippedBars>=1);
}finally{bt.runBacktestOnCandles=original;}
console.log('15m entry lab: synthetic frozen-engine integration, funnel nesting, regimes, chronology and accounting passed.');
