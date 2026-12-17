const fs=require('fs'),path=require('path'),assert=require('assert');
const DIR=path.resolve(__dirname,'../reports/research-campaigns/btc15m-entry-confirmation-v1');
function main(){
  const report=JSON.parse(fs.readFileSync(path.join(DIR,'report.json')));
  const original=JSON.parse(fs.readFileSync(path.join(DIR,'../btc-exit-lab-v1/report.json')));
  assert.equal(report.results.length,12);
  const summary=[];
  for(const r of report.results){
    const id=r.id.replace(/:(immediate|delay5m|confirmation)$/,''),control=report.results.find(x=>x.id===id+':immediate');
    const item={id:r.id,mode:r.mode,blocks:{},eligibleForFurtherScreening:true};
    for(const block of ['first','later']){
      const b=r.blocks[block],base=control.blocks[block],flat=new Set(base.opportunities.map(x=>x.time));
      assert.equal(b.opportunities.length,flat.size);
      assert(b.opportunities.every(x=>flat.has(x.time)),'Opportunity inventory should be independent of occupancy');
      if(r.mode==='immediate'){
        const before=original.results.find(x=>x.id===id)[block];
        assert.equal(b.trades,before.trades);assert(Math.abs(b.net-before.total.net)<.001);
      }
      for(const t of b.tradeList){const d=b.decisions.find(x=>x.fillTime===t.entryFillTime);assert(d);assert(t.entryFillTime>=t.entrySignalTime+900);if(r.mode==='confirmation')assert(t.entryFillTime>=t.entrySignalTime+1200);}
      const weeks=new Map();for(const t of b.tradeList){const week=Math.floor((t.exitFillTime-b.from)/(7*86400));weeks.set(week,(weeks.get(week)||0)+t.netPnl);}
      const top5=b.tradeList.map(t=>Math.max(0,t.netPnl)).sort((a,b)=>b-a).slice(0,5).reduce((a,b)=>a+b,0);
      const ids=new Set(b.tradeList.map(t=>t.entrySignalTime));
      const absentControl=base.tradeList.filter(t=>!ids.has(t.entrySignalTime));
      item.blocks[block]={trades:b.trades,returnPct:b.returnPct,net:b.net,gross:b.gross,costs:b.costs,profitFactor:b.profitFactor,drawdownPct:b.drawdownPct,netChangeVsImmediate:b.net-base.net,
        rawOpportunities:b.opportunities.length,occupiedOpportunities:b.opportunities.filter(x=>x.occupied).length,
        rejectedOrExpired:b.decisions.filter(d=>d.fillTime===null).length,netWithoutTop5Wins:b.net-top5,
        controlTradeSignalsNotExecuted:absentControl.length,profitableControlSignalsNotExecuted:absentControl.filter(t=>t.netPnl>0).length,
        weeklyRealizedNet:[...weeks].sort((a,b)=>a[0]-b[0]),adequateSample:b.adequateSample};
      item.eligibleForFurtherScreening&&=b.net>0&&b.adequateSample;
    }
    summary.push(item);
  }
  const output={at:new Date().toISOString(),paperOnly:true,note:'Exploratory reused development. No candidate promotion. Missing control signals include occupancy changes, not solely rejected entries; weekly bins are descriptive, not independent significance tests.',qualified:summary.filter(x=>x.eligibleForFurtherScreening).length,results:summary};
  fs.writeFileSync(path.join(DIR,'summary.json'),JSON.stringify(output,null,2));
  console.log('PASS: 12 variants / 24 blocks; all four controls reproduce original results; opportunity inventory and confirmed fill chronology verified.');
  console.log('Qualifying variants: '+output.qualified);
}
if(require.main===module)main();
