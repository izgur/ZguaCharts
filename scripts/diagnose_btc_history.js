const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const ROOT=path.resolve(__dirname,'..');
const DIR=path.join(ROOT,'reports/research-campaigns/btc-history-recovery-20261023');
const FROM=Date.UTC(2021,8,23)/1000,TO=Date.UTC(2023,5,29)/1000;
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function inspect(bars,from,to,step=300){
  const times=new Set(),duplicates=[],invalid=[];
  for(const b of bars){if(times.has(b.time))duplicates.push(b.time);times.add(b.time);
    if(!Number.isInteger(b.time)||b.time%step||b.time<from||b.time>=to||!['open','high','low','close','volume'].every(k=>Number.isFinite(b[k]))||b.low<=0||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close)||b.volume<0)invalid.push(b.time);}
  const gaps=[];for(let t=from;t<to;t+=step)if(!times.has(t)){const last=gaps.at(-1);if(last&&last.to===t)last.to+=step;else gaps.push({from:t,to:t+step});}
  return {expected:(to-from)/step,received:bars.length,duplicates,invalid,missing:gaps.reduce((s,g)=>s+(g.to-g.from)/step,0),gaps:gaps.map(g=>({...g,fromIso:new Date(g.from*1000).toISOString(),toIso:new Date(g.to*1000).toISOString(),bars:(g.to-g.from)/step}))};
}
async function fetchBars(interval,from,to){
  const u=new URL('https://api.bybit.com/v5/market/kline');u.search=new URLSearchParams({category:'spot',symbol:'BTCUSDT',interval:String(interval),start:String(from*1000),end:String(to*1000-1),limit:'1000'});
  for(let attempt=0;attempt<5;attempt++)try{
    const r=await fetch(u,{signal:AbortSignal.timeout(30000)}),body=await r.json();if(!r.ok||body.retCode!==0)throw new Error(`Bybit ${r.status}: ${body.retMsg}`);
    return (body.result?.list||[]).map(r=>({time:+r[0]/1000,open:+r[1],high:+r[2],low:+r[3],close:+r[4],volume:+r[5]})).sort((a,b)=>a.time-b.time);
  }catch(error){if(attempt===4)throw error;await new Promise(resolve=>setTimeout(resolve,1000*2**attempt));}
}
async function download(){
  fs.mkdirSync(path.join(DIR,'pages'),{recursive:true});
  let end=TO,bars=[];
  while(end>FROM){
    const file=path.join(DIR,'pages',`${end}.json`);let rows;
    if(fs.existsSync(file)){const saved=JSON.parse(fs.readFileSync(file));if(saved.hash!==digest(saved.rows)||saved.from!==FROM||saved.to!==end)throw new Error('Cached page changed.');rows=saved.rows;}
    else {rows=await fetchBars('5',FROM,end);fs.writeFileSync(file,JSON.stringify({from:FROM,to:end,rows,hash:digest(rows)}),{flag:'wx'});await new Promise(r=>setTimeout(r,150));}
    if(!rows.length)break;
    const oldest=rows[0].time;if(oldest>=end)throw new Error('Pagination did not progress.');
    bars.push(...rows);end=oldest;
    if(bars.length%20000===0)console.log(JSON.stringify({downloaded:bars.length,oldest:new Date(end*1000)}));
    fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase:'downloading',downloaded:bars.length,oldest:end,paperOnly:true}));
  }
  bars=bars.filter(b=>b.time>=FROM&&b.time<TO).sort((a,b)=>a.time-b.time);
  return bars;
}
async function main(){
  const bars=await download(),initial=inspect(bars,FROM,TO),probes=[],recovered=[];
  for(const gap of initial.gaps){
    // Target only the missing range; never synthesize flat or cross-venue bars.
    const response=await fetchBars('5',gap.from,gap.to),direct=response.filter(b=>b.time>=gap.from&&b.time<gap.to);
    recovered.push(...direct);
    const unresolved=inspect(direct,gap.from,gap.to);
    const minuteEvidence=[];
    for(const sub of unresolved.gaps){
      for(let from=sub.from;from<sub.to;from+=60000){
        const to=Math.min(sub.to,from+60000),minutes=await fetchBars('1',from,to),coverage=inspect(minutes,from,to,60);
        if(coverage.duplicates.length||coverage.invalid.length)throw new Error('One-minute evidence has duplicate or invalid bars.');
        minuteEvidence.push({from,to,coverage});
        const byTime=new Map(minutes.map(b=>[b.time,b]));
        for(let t=from;t<to;t+=300){const group=Array.from({length:5},(_,i)=>byTime.get(t+i*60)).filter(Boolean),complete=inspect(group,t,t+300,60);
          if(!complete.missing&&!complete.invalid.length&&!complete.duplicates.length){const row={time:t,open:group[0].open,high:Math.max(...group.map(b=>b.high)),low:Math.min(...group.map(b=>b.low)),close:group.at(-1).close,volume:group.reduce((s,b)=>s+b.volume,0)};
            recovered.push(row);fs.writeFileSync(path.join(DIR,`minute-evidence-${t}.json`),JSON.stringify({minutes:group,bar:row,hash:digest(group)}));}
        }
      }
    }
    probes.push({gap,directBars:direct.length,outsideRequestedRange:response.length-direct.length,responseFirst:response[0]?.time,responseLast:response.at(-1)?.time,minuteEvidence});
  }
  const merged=[...bars,...recovered].sort((a,b)=>a.time-b.time),final=inspect(merged,FROM,TO);
  const report={at:new Date().toISOString(),symbol:'BTCUSDT',source:'bybit_spot',from:FROM,to:TO,initial,probes,recovered:recovered.length,final,paperOnly:true};
  fs.writeFileSync(path.join(DIR,'diagnosis.json'),JSON.stringify(report,null,2));
  fs.writeFileSync(path.join(DIR,'bars.json'),JSON.stringify(merged));
  fs.writeFileSync(path.join(DIR,'bars.receipt.json'),JSON.stringify({hash:digest(merged),from:FROM,to:TO}));
  fs.writeFileSync(path.join(DIR,'status.json'),JSON.stringify({at:new Date().toISOString(),phase:'diagnosed',missing:final.missing,paperOnly:true}));
  console.log(JSON.stringify(report));
}
if(require.main===module)main().catch(error=>{console.error(error.stack);process.exitCode=1;});
module.exports={inspect,fetchBars,DIR,FROM,TO,digest};
