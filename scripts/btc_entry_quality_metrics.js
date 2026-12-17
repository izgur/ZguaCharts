const crypto=require('crypto');
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const week=t=>Math.floor((t-345600)/604800); // UTC Monday calendar blocks.
function rng(seed){let n=seed>>>0;return ()=>{n=(1664525*n+1013904223)>>>0;return n/4294967296;};}
function seed(text){return crypto.createHash('sha256').update(text).digest().readUInt32LE();}
function episode(signalTime,seconds,horizon,regime,map,to,feePct=.1,slippagePct=.02){
 const entryTime=signalTime+seconds,exitTime=entryTime+horizon*seconds;
 if(exitTime>=to)return null;
 const first=map.get(entryTime),last=map.get(exitTime);if(!first||!last)return null;
 let high=-Infinity,low=Infinity;
 for(let time=entryTime;time<exitTime;time+=300){const row=map.get(time);if(!row)return null;high=Math.max(high,row.high);low=Math.min(low,row.low);}
 const entry=first.open,exit=last.open,f=feePct/100,s=slippagePct/100;
 const net=cost=>((exit*(1-s*cost)*(1-f*cost))/(entry*(1+s*cost)*(1+f*cost))-1)*10000;
 return {signalTime,entryTime,exitTime,regime,week:week(signalTime),stratum:week(signalTime)+':'+regime,
  grossBps:(exit/entry-1)*10000,netBps:net(1),doubleCostNetBps:net(2),mfeBps:(high/entry-1)*10000,maeBps:(low/entry-1)*10000};
}
function nonoverlap(rows){const kept=[];let next=-Infinity;for(const row of [...rows].sort((a,b)=>a.entryTime-b.entryTime)){if(row.entryTime>=next){kept.push(row);next=row.exitTime;}}return kept;}
function summary(rows){return {count:rows.length,weeks:new Set(rows.map(r=>r.week)).size,meanGrossBps:mean(rows.map(r=>r.grossBps)),meanNetBps:mean(rows.map(r=>r.netBps)),meanDoubleCostNetBps:mean(rows.map(r=>r.doubleCostNetBps)),meanMfeBps:mean(rows.map(r=>r.mfeBps)),meanMaeBps:mean(rows.map(r=>r.maeBps)),positiveNetPct:rows.length?100*rows.filter(r=>r.netBps>0).length/rows.length:null};}
function matchedDraw(actual,pool,seedValue){
 const random=rng(seedValue),groups=new Map(),requirements=new Map();for(const r of pool){if(!groups.has(r.stratum))groups.set(r.stratum,[]);groups.get(r.stratum).push(r);}for(const r of actual)requirements.set(r.stratum,(requirements.get(r.stratum)||0)+1);
 const chosen=[];
 for(const [key,count]of [...requirements].sort((a,b)=>(groups.get(a[0])?.length||0)/a[1]-(groups.get(b[0])?.length||0)/b[1])){
  const candidates=(groups.get(key)||[]).map(r=>({r,rank:random()})).sort((a,b)=>a.rank-b.rank),selected=[];
  for(const {r}of candidates){if(chosen.concat(selected).some(q=>r.entryTime<q.exitTime&&q.entryTime<r.exitTime))continue;selected.push(r);if(selected.length===count)break;}
  if(selected.length!==count)return null;chosen.push(...selected);
 }
 return chosen.sort((a,b)=>a.entryTime-b.entryTime);
}
function weeklyInterval(rows,key,alpha,seedValue,replicates=5000){
 const groups=new Map();for(const r of rows){if(!groups.has(r.week))groups.set(r.week,[]);groups.get(r.week).push(r[key]);}
 const values=[...groups.values()].map(a=>({sum:a.reduce((s,n)=>s+n,0),count:a.length}));if(values.length<2)return {blocks:values.length,lower:null,upper:null};
 const random=rng(seedValue),samples=[];for(let b=0;b<replicates;b++){let sum=0,count=0;for(let i=0;i<values.length;i++){const v=values[Math.floor(random()*values.length)];sum+=v.sum;count+=v.count;}samples.push(sum/count);}samples.sort((a,b)=>a-b);
 return {blocks:values.length,lower:samples[Math.floor(alpha*(samples.length-1))],upper:samples[Math.floor((1-alpha)*(samples.length-1))],replicates,alpha};
}
function compare(actual,pool,label,{draws=100,alpha=.05/54}={}){
 if(!actual.length)return {label,validDraws:0,requestedDraws:draws,available:false,reason:'no_complete_nonoverlapping_signals'};
 const matched=[];for(let i=0;i<draws;i++){const rows=matchedDraw(actual,pool,seed(label+':'+i));if(rows)matched.push(rows);}
 if(matched.length<Math.ceil(draws*.8))return {label,validDraws:matched.length,requestedDraws:draws,available:false,reason:'insufficient_exact_week_regime_nonoverlapping_matches'};
 const benchmarkByWeek=new Map();for(const rows of matched)for(const r of rows){if(!benchmarkByWeek.has(r.week))benchmarkByWeek.set(r.week,[]);benchmarkByWeek.get(r.week).push(r.netBps);}
 const residuals=actual.map(r=>({...r,excessBps:r.netBps-mean(benchmarkByWeek.get(r.week))}));
 const weeks=[...new Set(actual.map(r=>r.week))],actualWeekly=new Map(weeks.map(w=>[w,{sum:actual.filter(r=>r.week===w).reduce((s,r)=>s+r.netBps,0),count:actual.filter(r=>r.week===w).length}]));
 const matchedWeekly=matched.map(rows=>new Map(weeks.map(w=>[w,rows.filter(r=>r.week===w).reduce((s,r)=>s+r.netBps,0)])));
 const random=rng(seed(label+':paired-ci')),samples=[];
 for(let b=0;b<5000;b++){const draw=matchedWeekly[Math.floor(random()*matchedWeekly.length)];let sum=0,count=0;for(let i=0;i<weeks.length;i++){const w=weeks[Math.floor(random()*weeks.length)],a=actualWeekly.get(w);sum+=a.sum-draw.get(w);count+=a.count;}samples.push(sum/count);}samples.sort((a,b)=>a-b);
 const excessInterval={blocks:weeks.length,lower:weeks.length>=2?samples[Math.floor(alpha*(samples.length-1))]:null,upper:weeks.length>=2?samples[Math.floor((1-alpha)*(samples.length-1))]:null,replicates:5000,alpha,method:'Paired calendar-week resampling plus fixed-ensemble benchmark-draw resampling'};
 return {label,available:true,validDraws:matched.length,requestedDraws:draws,meanBenchmarkNetBps:mean(matched.map(rows=>mean(rows.map(r=>r.netBps)))),meanExcessBps:mean(residuals.map(r=>r.excessBps)),excessInterval,
  note:'Exact signal-week and causal-regime frequencies; same cost, horizon and within-draw nonoverlap. Paired weekly bootstrap includes benchmark ensemble draw variation; descriptive, not untouched validation.'};
}
function screen(result){const reasons=[];
 if(result.signal.count<30)reasons.push('insufficient_nonoverlapping_signals');if(result.signal.weeks<6)reasons.push('insufficient_calendar_weeks');
 if(!(result.absoluteDoubleCostInterval.lower>0))reasons.push('no_positive_cost_stressed_lower_bound');
 for(const [key,benchmark]of Object.entries(result.benchmarks))if(!benchmark.available)reasons.push(key+'_unavailable');else if(!(benchmark.excessInterval.lower>0))reasons.push(key+'_no_positive_excess_lower_bound');
 return reasons;
}
module.exports={mean,week,rng,seed,episode,nonoverlap,summary,matchedDraw,weeklyInterval,compare,screen};
