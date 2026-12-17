const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const lab = require('./btc_exit_lab');
const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
function summarize(rows) {
  return {count:rows.length, net:rows.reduce((s,r)=>s+r.net,0), gross:rows.reduce((s,r)=>s+r.gross,0),
    costs:rows.reduce((s,r)=>s+r.costs,0), winRate:mean(rows.map(r=>Number(r.net>0))),
    forwardBps:Object.fromEntries([1,4,8,16].map(h=>[h,mean(rows.filter(r=>r.forward[h]!==null).map(r=>r.forward[h]))]))};
}
function main() {
  const plan=JSON.parse(fs.readFileSync(path.join(lab.DIR,'plan.json')));
  const input=JSON.parse(fs.readFileSync(path.resolve('reports/research-campaigns/btc-fixed-history-v1/4h/input.json')));
  if(crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex')!==plan.inputs['4h']) throw Error('Input changed');
  const {p,backtest}=lab.interfaces('15m');
  const signals=p.aggregate(input.execution,900), indices=new Map(signals.map((b,i)=>[b.time,i]));
  const execution=new Map(input.execution.map(b=>[b.time,b]));
  const output={createdAt:new Date().toISOString(),symbol:'BTCUSDT',venue:'bybit_spot',paperOnly:true,
    note:'Reused development data, not independent validation. Features use closed signal candles only. Forward returns are raw price moves, not executable strategy profits. No rule selection.',results:[]};
  for(const job of plan.jobs.filter(j=>j.timeframe==='15m'&&j.mode==='original')) {
    const rows=[];
    for(const [block,from,to] of [['first',job.from,job.split],['later',job.split,job.to]]) {
      const candles=signals.filter(b=>b.time>=from-p.POLICY.warmupSeconds&&b.time<to);
      const result=backtest.runBacktestOnCandles({source:'bybit_spot',symbol:'BTCUSDT',strategy:job.candidate.strategy,interval:'15m',executionInterval:'5m',candles,
        executionCandles:input.execution.filter(b=>b.time>=candles[0].time&&b.time<to),tradeStartTime:from,
        params:{...job.candidate.params,strictResearch:true,shortMode:false,reversionDirection:'long',accountEquity:10000,riskPct:.0025,maxPositionPct:100,maxNotional:10000,fillModel:'next-open',feePct:.1,slippagePct:.02}});
      for(const t of result.tradeList) {
        const i=indices.get(t.entrySignalTime); if(i===undefined||i<21) throw Error('Missing signal');
        const b=signals[i],prev=signals.slice(i-20,i),tr=signals.slice(i-13,i+1).map((c,k)=>Math.max(c.high-c.low,Math.abs(c.high-signals[i-14+k].close),Math.abs(c.low-signals[i-14+k].close)));
        const atr=mean(tr), fill=execution.get(t.entryFillTime); if(!fill) throw Error('Missing fill');
        const forward=Object.fromEntries([1,4,8,16].map(h=>{const end=t.entryFillTime+h*900,bar=execution.get(end-300);return [h,end<=to&&bar ? (bar.close/fill.open-1)*10000:null];}));
        rows.push({block,time:t.entrySignalTime,fillTime:t.entryFillTime,net:t.netPnl,gross:t.grossPnl,costs:t.feePaid+t.slippagePaid,
          utcHour:new Date(t.entrySignalTime*1000).getUTCHours(),weekend:[0,6].includes(new Date(t.entrySignalTime*1000).getUTCDay()),
          atrBps:atr/b.close*10000,rangeAtr:(b.high-b.low)/atr,volumeRatio:b.volume/mean(prev.map(c=>c.volume)),
          extensionAtr:(b.close-mean(prev.map(c=>c.close)))/atr,forward});
      }
    }
    const groups={};
    for(const block of ['first','later']) {
      const rr=rows.filter(r=>r.block===block);let last=-Infinity;
      const separated=rr.filter(r=>{if(r.fillTime-last<16*900)return false;last=r.fillTime;return true;});
      groups[block]={all:summarize(rr),nonOverlappingFourHour:summarize(separated)};
      for(const [name,predicate] of Object.entries({atrBelow24bps:r=>r.atrBps<24,atrAtLeast24bps:r=>r.atrBps>=24,extendedAbove2Atr:r=>r.extensionAtr>2,notExtendedAbove2Atr:r=>r.extensionAtr<=2,rangeAbove2Atr:r=>r.rangeAtr>2,volumeBelow1:r=>r.volumeRatio<1,volumeAtLeast1:r=>r.volumeRatio>=1,weekend:r=>r.weekend,weekday:r=>!r.weekend})) groups[block][name]=summarize(rr.filter(predicate));
    }
    output.results.push({id:job.id,groups,rows});
  }
  const dir=path.resolve('reports/research-campaigns/btc15m-entry-audit-20261023');fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'audit.json'),JSON.stringify(output,null,2));
  console.log(JSON.stringify(output.results.map(r=>({id:r.id,groups:r.groups})),null,2));
}
if(require.main===module)main();
module.exports={summarize};
