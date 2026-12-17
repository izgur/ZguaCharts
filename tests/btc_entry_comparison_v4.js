const assert=require('assert'),path=require('path'),{evaluate,screen}=require('../scripts/btc_entry_comparison_v4');
assert.deepEqual(screen({trades:30,net:1,profitFactor:1.3,drawdownPct:1},30),[]);
assert(screen({trades:0,net:0,profitFactor:null,drawdownPct:0},30).includes('insufficient_trades'));
for(const [timeframe,seconds,warmup]of [['15m',900,400],['1h',3600,400],['4h',14400,600]]){
 const engine=path.resolve('reports/research-campaigns/btc-exit-lab-v1',timeframe,'engine'),tactics=require(path.join(engine,'core/strategies/btc15m'));
 const candidate=tactics.candidates().find(c=>c.atrMultiplier===3&&c.params.setupProfile==='selective');
 const start=1696118400,total=warmup+32,execution=Array.from({length:total*seconds/300},(_,i)=>{const close=100+i*.0002+Math.sin(i*.09)*.5;return {time:start+i*300,open:close-.02,close,high:close+.08,low:close-.08,volume:100};});
 for(const kind of ['control','volume-continuation','failed-breakdown-reclaim']){
  const result=evaluate({id:timeframe+kind,timeframe,seconds,kind,candidate,tactic:'Btc'+timeframe+'Test'}, {name:'test',from:start+warmup*seconds,to:start+total*seconds},{id:'base',cost:1,delay:0},{riskPct:.0025,feePct:.1,slippagePct:.02,minimumTrades:{[timeframe]:10}},execution,engine);
  assert.equal(result.funnel.evaluatedBars,32);assert.equal(result.tradeList.length,result.metrics.trades);assert(result.funnel.qualified<=result.funnel.patterns);assert.equal(result.funnel.filledEntries,result.metrics.trades);
 }
}
console.log('V4 comparison: all three frozen timeframe engines, direct controls, opportunity coverage and accounting passed');
