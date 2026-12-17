(function(root){
 'use strict';
 let options,timer,generation=0,lastId='';const cache=new Map(),pending=new Map();
 const section=()=>document.getElementById('chart-performance-section');
 async function daily(source,symbol){
  if(source==='bybit'&&['BTCUSDT','ETHUSDT'].includes(symbol))try{const response=await fetch('/api/market-data/series?'+new URLSearchParams({metric:'price',symbol,interval:'1d',days:'0'}),{signal:AbortSignal.timeout(12000)});if(response.ok){const payload=await response.json();return {data:payload.series[0].data,updated:Date.now(),stale:payload.stale};}}catch{}
  const response=await fetch('/api/candles?'+new URLSearchParams({source,symbol,timeframe:'1d',limit:'2000',visible_charts:'1'}),{signal:AbortSignal.timeout(25000)});const payload=await response.json();if(!response.ok)throw new Error('Daily history unavailable');return {data:(payload.candles||[]).map(row=>({time:row.time,value:row.close})),updated:Date.now()};
 }
 async function refresh(){
  if(!options||options.ready&&!options.ready()||!section()?.open||options.prefs.performanceVisible===false)return;
  const pane=options.active();if(!pane?.symbolSelect.value||!pane.sourceSelect.value)return;
  const id=pane.sourceSelect.value+':'+pane.symbolSelect.value,current=++generation;
  if(id!==lastId){lastId=id;MarketPerformance.render(document.getElementById('chart-performance-grid'),MarketPerformance.calculate([]));}
  const context=document.getElementById('chart-performance-context'),status=document.getElementById('chart-performance-status');context.textContent=pane.symbolSelect.value+' · '+pane.sourceSelect.value;status.textContent='Loading daily history...';
  try{
   let result=cache.get(id);
   if(!result||Date.now()-result.updated>300000){
    if(pending.size&&!pending.has(id)){schedule();return;}
    if(!pending.has(id))pending.set(id,daily(pane.sourceSelect.value,pane.symbolSelect.value).then(value=>{cache.set(id,value);while(cache.size>8)cache.delete(cache.keys().next().value);return value;}).finally(()=>pending.delete(id)));
    result=await pending.get(id);
   }
   if(current!==generation||options.active()!==pane||id!==pane.sourceSelect.value+':'+pane.symbolSelect.value||options.prefs.performanceVisible===false)return;
   MarketPerformance.render(document.getElementById('chart-performance-grid'),MarketPerformance.calculate(result.data));status.textContent='Price change · available daily closes'+(result.stale?' · stale snapshot':'');
  }catch{if(current===generation){MarketPerformance.render(document.getElementById('chart-performance-grid'),MarketPerformance.calculate([]));status.textContent='Daily history unavailable. Retry with the refresh button.';}}
 }
 function schedule(){clearTimeout(timer);timer=setTimeout(refresh,300);}
 function configure(value){options=value;section().open=options.prefs.performanceOpen!==false;section().hidden=options.prefs.performanceVisible===false;section().addEventListener('toggle',()=>{options.prefs.performanceOpen=section().open;options.save();if(section().open)schedule();});document.getElementById('chart-performance-refresh').onclick=()=>{const pane=options.active();if(pane)cache.delete(pane.sourceSelect.value+':'+pane.symbolSelect.value);schedule();};setInterval(()=>{if(!document.hidden)schedule();},300000);schedule();}
 root.ChartPerformance={configure,refresh:schedule};
})(window);
