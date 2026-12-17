const fs=require('fs'),path=require('path'),crypto=require('crypto'),edge=require('./btc_spot_flow_edge_audit'),stats=require('./btc_entry_quality_metrics');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function correlation(rows,x,y){
 const values=rows.map(r=>[r[x],r[y]]).filter(p=>p.every(Number.isFinite));if(values.length<3)return null;
 const a=stats.mean(values.map(p=>p[0])),b=stats.mean(values.map(p=>p[1]));let xx=0,yy=0,xy=0;
 for(const [x,y]of values){xx+=(x-a)**2;yy+=(y-b)**2;xy+=(x-a)*(y-b);}return xx>0&&yy>0?xy/Math.sqrt(xx*yy):null;
}
function partial(rows,feature){
 const r=correlation(rows,feature,'grossBps'),a=correlation(rows,feature,'priceMomentumBps'),b=correlation(rows,'priceMomentumBps','grossBps');
 if([r,a,b].some(x=>x===null))return null;const denominator=(1-a*a)*(1-b*b);return denominator>1e-12?(r-a*b)/Math.sqrt(denominator):null;
}
function distribution(rows,key){const a=rows.map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b);return {n:a.length,p10:a.length?a[Math.floor((a.length-1)*.1)]:null,p50:a.length?a[Math.floor((a.length-1)*.5)]:null,p90:a.length?a[Math.floor((a.length-1)*.9)]:null};}
function main(){
 const dir=edge.DIR,plan=JSON.parse(fs.readFileSync(path.join(dir,'plan.json')));edge.verify(plan);
 const input=JSON.parse(fs.readFileSync(path.join(dir,'input-snapshot.json')));if(hash(input)!==JSON.parse(fs.readFileSync(path.join(dir,'input.receipt.json'))).hash)throw Error('Flow snapshot changed');
 const original=JSON.parse(fs.readFileSync(path.join(dir,'report.json'))),built=edge.buildEpisodes(input.assessment,input.availabilityByMinuteMs,input.asOfMs),rows=[];
 for(const horizon of [15,60])for(const part of ['training','validation']){
  const cohort=stats.nonoverlap(built.rows.filter(r=>r.horizon===horizon&&(part==='training'?r.exitTime<original.data.cutDay*86400000:r.entryTime>=original.data.cutDay*86400000)));
  rows.push({horizonMinutes:horizon,part,episodes:cohort.length,days:new Set(cohort.map(r=>r.day)).size,
   priceReturnCorrelation:correlation(cohort,'priceMomentumBps','grossBps'),takerReturnCorrelation:correlation(cohort,'takerImbalance','grossBps'),depthReturnCorrelation:correlation(cohort,'depthImbalance','grossBps'),
   takerPartialCorrelationControllingPrice:partial(cohort,'takerImbalance'),depthPartialCorrelationControllingPrice:partial(cohort,'depthImbalance'),
   features:Object.fromEntries(['priceMomentumBps','takerImbalance','depthImbalance'].map(k=>[k,distribution(cohort,k)]))});
 }
 const report={at:new Date().toISOString(),symbol:'BTCUSDT',paperOnly:true,inputHash:hash(input),rows,eligibleForStrategy:false,
  note:'Descriptive continuous-feature audit of ALL eligible nonoverlapping episodes, not just the rare threshold rule. No fitted threshold, significance claim, calibrated probability or executable-PnL inference. Partial correlation controls one price feature only, not all confounders. Too few days for validation.'};
 fs.writeFileSync(path.join(dir,'continuous-feature-diagnostics.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report));
}
if(require.main===module)main();module.exports={correlation,partial,distribution};
