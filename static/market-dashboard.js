(function(){
 'use strict';
 const $=id=>document.getElementById(id),key='zgua-market-data-preferences';
 const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const icons=()=>window.lucide?.createIcons();
 let catalogue,account=null,group='all',onlyFavourites=false,limit=9,favourites=new Set(),chart=null,busy=false,timer;
 const priority=['bybit','deribit','defillama','alternative','coinalyze','coinmetrics','glassnode','coinglass'];
 const iconFor={derivatives:'chart-no-axes-combined',onchain:'blocks',defi:'droplets',macro:'globe'};
 async function api(url,options){const response=await fetch(url,options);const body=await response.json();if(!response.ok)throw new Error(body.error||'Snapshot unavailable');return body;}
 function render(){
  const q=$('hub-query').value.trim().toLowerCase();
  const rows=catalogue.sources.filter(row=>(group==='all'||row.group===group)&&(!onlyFavourites||favourites.has(row.id))&&(!q||(row.name+' '+row.group+' '+row.metrics.map(id=>catalogue.metrics.find(metric=>metric.id===id)?.name).join(' ')+' '+row.capabilities.join(' ')).toLowerCase().includes(q)))
   .sort((a,b)=>{const x=priority.indexOf(a.id),y=priority.indexOf(b.id);return (x<0?999:x)-(y<0?999:y)||a.name.localeCompare(b.name);});
  const access={free:'Free API',paid:'Paid API',unknown:'Access not verified',library:'Charting library',opensource:'Open-source tooling'};
  $('hub-sources').innerHTML=rows.slice(0,limit).map(row=>`<article class="hub-source"><div class="source-top"><span class="provider-mark"><i data-lucide="${iconFor[row.group]}"></i></span><h3>${safe(row.name)}</h3><button data-favourite="${row.id}" aria-label="Favourite ${safe(row.name)}" aria-pressed="${favourites.has(row.id)}" title="Favourite"><i data-lucide="star"></i></button></div><span class="source-access ${row.access}">${access[row.access]}</span><p>${safe(row.metrics.length?row.metrics.map(id=>catalogue.metrics.find(metric=>metric.id===id)?.name).join(', '):catalogue.groups.find(g=>g.id===row.group).name)}</p><div class="source-tags">${row.capabilities.map(flag=>`<span>${safe(flag.replaceAll('-',' '))}</span>`).join('')}</div><div class="source-actions"><a href="${row.chartUrl}" target="_blank" rel="noopener noreferrer"><i data-lucide="external-link"></i>Open source</a>${row.docsUrl?`<a href="${row.docsUrl}" target="_blank" rel="noopener noreferrer"><i data-lucide="code-2"></i>API Docs</a>`:''}${row.metrics.some(id=>catalogue.metrics.find(metric=>metric.id===id)?.available)?`<a href="/community/market-data#metrics=${['price',...row.metrics].filter((id,index,array)=>array.indexOf(id)===index&&catalogue.metrics.find(metric=>metric.id===id)?.available).slice(0,8).join(',')}"><i data-lucide="chart-line"></i>Explore</a>`:''}</div></article>`).join('');
  $('hub-status').textContent=rows.length?Math.min(limit,rows.length)+' / '+rows.length+' sources':'No matching sources';$('hub-more').hidden=rows.length<=limit;
  $('hub-favourites').setAttribute('aria-pressed',String(onlyFavourites));icons();
 }
 async function saveFavourites(){
  const localKey=account?.user?'account:'+account.user.id+':'+key:key;
  let prefs={};try{prefs=JSON.parse(localStorage.getItem(localKey)||'{}');}catch{}
  prefs.favourites=[...favourites];localStorage.setItem(localKey,JSON.stringify(prefs));
  if(!account?.user)return;
  try{const fresh=await api('/api/account/session');if(fresh.user?.id!==account.user.id)throw new Error('Account changed');const current=JSON.parse(fresh.profile?.[key]||'{}');current.favourites=[...favourites];await api('/api/account/profile',{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':fresh.csrf},body:JSON.stringify({revision:fresh.revision,profile:{...fresh.profile,[key]:JSON.stringify(current)}})});}catch{$('hub-status').textContent='Favourites saved on this device; account sync unavailable.';}
 }
 function format(value,unit){if(!Number.isFinite(value))return '—';return new Intl.NumberFormat(undefined,{maximumFractionDigits:unit.includes('%')?4:2,notation:Math.abs(value)>=1e6?'compact':'standard'}).format(value)+(unit.includes('%')?'%':unit==='USDT'?' USDT':unit==='BTC'?' BTC':'');}
 async function renderPrice(payload){
  if(!window.LightweightCharts)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/static/lightweight-charts.standalone.production.js';script.onload=resolve;script.onerror=reject;document.head.append(script);});
  chart?.remove();$('hub-price-chart').textContent='';
  chart=LightweightCharts.createChart($('hub-price-chart'),{autoSize:true,layout:{background:{color:'#101417'},textColor:'#9aaab5',fontSize:11},grid:{vertLines:{color:'#28343b'},horzLines:{color:'#28343b'}},rightPriceScale:{minimumWidth:80},timeScale:{timeVisible:true},crosshair:{mode:0}});
  if(window.ChartLocalTime)chart.applyOptions(ChartLocalTime.options());
  const series=chart.addSeries?chart.addSeries(LightweightCharts.LineSeries,{color:'#54c9b0',lineWidth:2}):chart.addLineSeries({color:'#54c9b0',lineWidth:2});series.setData(payload.series[0].data);chart.timeScale().fitContent();
  $('hub-chart-status').textContent='Bybit linear perpetual · 4-hour closes · '+payload.coverage.points+' observations · '+(payload.stale?'Stale snapshot':'Updated '+new Date(payload.updated*1000).toLocaleString());
 }
 async function refresh(){
  if(busy)return;busy=true;$('hub-refresh').disabled=true;
  const slots=[['btc','Bitcoin','price','BTCUSDT'],['eth','Ethereum','price','ETHUSDT'],['oi','BTC open interest','oi','BTCUSDT'],['funding','BTC funding','funding','BTCUSDT'],['sentiment','Fear & Greed','sentiment','BTCUSDT']];
  $('hub-stats').innerHTML=slots.map(([id,name])=>`<div class="market-stat"><small>${name}</small><strong id="stat-${id}">—</strong><span class="stat-note" id="stat-note-${id}">Loading cached data</span></div>`).join('');
  try{for(const [id,,metric,symbol] of slots){
   try{const payload=await api('/api/market-data/series?'+new URLSearchParams({metric,symbol,interval:'4h',days:'30'}));const series=payload.series[0],last=series.data.at(-1);$('stat-'+id).textContent=format(last?.value,series.unit);const note=$('stat-note-'+id);note.textContent=payload.stale?'Stale snapshot':payload.source+' · '+new Date(payload.updated*1000).toLocaleTimeString();note.classList.toggle('stale',payload.stale);if(id==='btc')await renderPrice(payload);}catch{$('stat-note-'+id).textContent='Snapshot unavailable';if(id==='btc'){$('hub-price-chart').textContent='No collected BTC price snapshot';$('hub-chart-status').textContent='Other datasets remain independent.';}}
  }}finally{busy=false;$('hub-refresh').disabled=false;}
 }
 async function init(){
  catalogue=await api('/api/market-data/catalog');
  try{account=await api('/api/account/session');const raw=account.user?account.profile?.[key]:localStorage.getItem(key);const prefs=JSON.parse(raw||'{}');favourites=new Set(Array.isArray(prefs.favourites)?prefs.favourites:[]);}catch{}
  $('hub-source-count').textContent=catalogue.sources.length+' data sources';
  $('hub-groups').innerHTML=[{id:'all',name:'All'},...catalogue.groups].map(row=>`<button data-group="${row.id}" aria-pressed="${row.id==='all'}">${safe(row.name)}</button>`).join('');
  $('hub-integrations').innerHTML=catalogue.metrics.filter(row=>row.available).map(row=>`<div class="integration"><span>${safe(row.name)}</span><span>${safe(row.sourceName)}</span></div>`).join('');
  $('hub-groups').onclick=event=>{const button=event.target.closest('[data-group]');if(!button)return;group=button.dataset.group;limit=9;for(const node of $('hub-groups').children)node.setAttribute('aria-pressed',String(node===button));render();};
  $('hub-query').oninput=()=>{limit=9;render();};$('hub-search-form').onsubmit=event=>{event.preventDefault();render();$('hub-sources').scrollIntoView({behavior:'smooth',block:'start'});};
  $('hub-favourites').onclick=()=>{onlyFavourites=!onlyFavourites;limit=9;render();};$('hub-more').onclick=()=>{limit+=12;render();};
  $('hub-sources').onclick=event=>{const button=event.target.closest('[data-favourite]');if(!button)return;favourites.has(button.dataset.favourite)?favourites.delete(button.dataset.favourite):favourites.add(button.dataset.favourite);render();clearTimeout(timer);timer=setTimeout(saveFavourites,500);};
  $('hub-refresh').onclick=refresh;render();icons();refresh();
 }
 init().catch(()=>{$('hub-status').textContent='Source directory unavailable. Try refreshing.';});
 window.addEventListener('pagehide',()=>chart?.remove());
})();
