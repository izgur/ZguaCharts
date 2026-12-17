(function(){
 'use strict';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let request,icons,snapshot,nodes=[],selected=null,resizeObserver,layoutKey='',getSources=()=>({}),period='1d',generation=0,loading=0;
 const nativeValues=new Map(),controllers=new Set(),images=new Map();
 const periods=['1s','1m','2m','3m','5m','6m','12m','15m','30m','1h','2h','4h','6h','12h','1d','1w','1M','1y'];
 const number=n=>new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(n);
 const pct=n=>Number.isFinite(n)?(n>0?'+':'')+number(n)+'%':'N/A';
 function market(coin){
  if((snapshot?.coins||[]).filter(c=>c.symbol===coin.symbol).length!==1)return null;
  const sources=getSources(),symbol=coin.symbol+'USDT';
  for(const source of ['bybit','bybit_spot','binance','binance_spot',...Object.keys(sources)]){
   if(sources[source]?.symbols?.includes(symbol))return {source,symbol};
  }
  return null;
 }
 function chartUrl(coin){const pair=market(coin);return pair?'/charts?'+new URLSearchParams({...pair,timeframe:period,fullscreen:'1'}):null;}
 function change(coin){
  const cached=nativeValues.get(coin.id+':'+period);
  if(cached&&Date.now()-cached.at<60000)return cached.value;
  return coin.performance?.[period]??(period==='1d'?coin.change24h:null);
 }
 function visibleCoins(){
  const term=document.getElementById('bubble-search').value.trim().toLowerCase(),ranks=document.getElementById('bubble-ranks').value;
  return (snapshot?.coins||[]).filter(c=>(ranks==='200'||(ranks==='second'?c.rank>100:c.rank<=Number(ranks)))&&(!term||(c.symbol+' '+c.name).toLowerCase().includes(term))).map(c=>({...c,change:change(c),bubbleWeight:document.getElementById('bubble-size').value==='cap'?c.marketCap:Math.max(.12,Math.abs(change(c)||0))}));
 }
 function status(){
  const coins=visibleCoins(),available=coins.filter(c=>Number.isFinite(c.change)).length;
  document.getElementById('bubbles-status').textContent=`${available}/${coins.length} values · ${period==='1M'?'30 days':period} · ${loading?'Loading exchange history ('+loading+' remaining) · ':''}CoinGecko ranking / exchange candle changes · snapshot ${new Date(snapshot.updated*1000).toLocaleString()}${snapshot.stale?' · stale':''}${available<coins.length?' · grey = unavailable history':''}`;
 }
 function renderList(){
  document.getElementById('bubble-list').innerHTML='<details><summary>All markets</summary><div>'+visibleCoins().map(c=>{const url=chartUrl(c);return `<a ${url?'href="'+esc(url)+'"':'aria-disabled="true"'} title="${url?'Open fullscreen chart':'No unambiguous supported exchange pair'}">#${c.rank} ${esc(c.name)} <span class="${c.change>=0?'positive':'negative'}">${pct(c.change)}</span></a>`;}).join('')+'</div></details>';
 }
 async function loadPeriod(){
  const epoch=++generation;controllers.forEach(c=>c.abort());controllers.clear();loading=0;layoutKey='';
  for(const [key,value] of nativeValues)if(Date.now()-value.at>300000)nativeValues.delete(key);
  document.querySelectorAll('[data-bubble-period]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.bubblePeriod===period)));
  document.getElementById('bubble-timeframe').value=period;
  const jobs=(snapshot?.coins||[]).filter(c=>change(c)===null&&market(c)&&!['1M','1y'].includes(period));
  loading=jobs.length;status();renderList();paint();
  async function worker(){while(jobs.length&&epoch===generation){
   const coin=jobs.shift(),pair=market(coin),controller=new AbortController();controllers.add(controller);
   const timeout=setTimeout(()=>controller.abort(),20000);
   try{
    const response=await fetch('/api/candles?'+new URLSearchParams({...pair,timeframe:period,limit:'50',live_tail:'true'}),{signal:controller.signal});
    if(!response.ok)throw new Error('History unavailable');const payload=await response.json(),rows=payload.candles||[],last=rows.at(-1),previous=rows.at(-2);
    const match=period.match(/^(\d+)(s|m|h|d|w)$/),seconds=match?Number(match[1])*({s:1,m:60,h:3600,d:86400,w:604800}[match[2]]):0;
    const value=previous?.close>0&&last?.close>0&&last.time-previous.time===seconds?(last.close/previous.close-1)*100:null;
    if(epoch===generation)nativeValues.set(coin.id+':'+period,{value,at:Date.now()});
   }catch{if(epoch===generation)nativeValues.set(coin.id+':'+period,{value:null,at:Date.now()});}
   finally{clearTimeout(timeout);controllers.delete(controller);if(epoch===generation){loading--;status();}}
  }}
  await Promise.all([worker(),worker(),worker()]);
  if(epoch===generation){layoutKey='';status();renderList();paint();}
 }
 function layout(coins,width,height){
  const weights=coins.map(c=>c.bubbleWeight),area=weights.reduce((sum,w)=>sum+w,0)*Math.PI;
  const aspect=width/Math.max(1,height),initial=Math.sqrt(width*height*.52/Math.max(area,1));
  for(let attempt=0;attempt<8;attempt++){
   const scale=initial*Math.pow(.88,attempt),placed=[];
   const sorted=coins.map((c,i)=>({...c,r:Math.max(3,Math.sqrt(weights[i])*scale)})).sort((a,b)=>b.r-a.r);
   let fits=true;
   for(const coin of sorted){
    let found=false;
    for(let k=0;k<5500;k++){
     const angle=k*2.39996323,distance=Math.sqrt(k)*3.3;
     const x=width/2+Math.cos(angle)*distance*Math.sqrt(aspect),y=height/2+Math.sin(angle)*distance/Math.sqrt(aspect);
     if(x-coin.r<2||x+coin.r>width-2||y-coin.r<2||y+coin.r>height-2)continue;
     if(placed.some(p=>(p.x-x)**2+(p.y-y)**2<(p.r+coin.r+3)**2))continue;
     placed.push({...coin,x,y});found=true;break;
    }
    if(!found){fits=false;break;}
   }
   if(fits){
    const left=Math.min(...placed.map(c=>c.x-c.r)),right=Math.max(...placed.map(c=>c.x+c.r)),top=Math.min(...placed.map(c=>c.y-c.r)),bottom=Math.max(...placed.map(c=>c.y+c.r));
    const zoom=Math.min((width-10)/(right-left),(height-10)/(bottom-top))*.98;
    return placed.map(c=>({...c,x:width/2+(c.x-(left+right)/2)*zoom,y:height/2+(c.y-(top+bottom)/2)*zoom,r:c.r*zoom}));
   }
  }
  // Extremely narrow surfaces retain every market in bounded, non-overlapping cells.
  const columns=Math.max(1,Math.ceil(Math.sqrt(coins.length*aspect))),rows=Math.ceil(coins.length/columns),cw=width/columns,ch=height/rows;
  return coins.map((c,i)=>({...c,x:(i%columns+.5)*cw,y:(Math.floor(i/columns)+.5)*ch,r:Math.max(1,Math.min(cw,ch)*.4*Math.sqrt(weights[i]/Math.max(...weights)))}));
 }
 function paint(){
  const canvas=document.getElementById('bubble-canvas');if(!document.getElementById('market-bubbles').open)return;
  const box=canvas.getBoundingClientRect(),width=box.width,height=box.height,dpr=Math.min(devicePixelRatio||1,2);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);ctx.clearRect(0,0,width,height);
  const coins=visibleCoins(),key=[width,height,snapshot?.updated,period,document.getElementById('bubble-ranks').value,document.getElementById('bubble-search').value,document.getElementById('bubble-size').value].join(':');
  if(key!==layoutKey){nodes=layout(coins,width,height);layoutKey=key;}
  for(const coin of nodes){
   const value=change(coin),known=Number.isFinite(value),up=value>=0,color=known?(up?'#46d48d':'#ed5663'):'#6b7881';ctx.beginPath();ctx.arc(coin.x,coin.y,coin.r,0,Math.PI*2);
   const fill=ctx.createRadialGradient(coin.x,coin.y,coin.r*.45,coin.x,coin.y,coin.r);fill.addColorStop(0,'#131719');fill.addColorStop(.85,known?(up?'#14392a':'#3d1b22'):'#22272d');fill.addColorStop(1,color);
   ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=selected===coin.id?'#ffffff':color;ctx.lineWidth=selected===coin.id?2.5:1.5;ctx.stroke();
   if(coin.r<13)continue;
   ctx.fillStyle='#edf2f7';let size=coin.r>35?Math.min(25,Math.round(coin.r*.35)):12;ctx.font=`600 ${size}px Arial`;
   while(size>7&&ctx.measureText(coin.symbol).width>coin.r*1.7){size--;ctx.font=`600 ${size}px Arial`;}
   const hasLogo=coin.image&&coin.r>28;
   ctx.textAlign='center';ctx.fillText(coin.symbol,coin.x,coin.y+(hasLogo?coin.r*.18:coin.r>22?-2:3));
   if(coin.r>22){ctx.font=`${Math.min(13,Math.max(10,coin.r*.2))}px Arial`;ctx.fillText(pct(value),coin.x,coin.y+(hasLogo?coin.r*.55:Math.min(22,coin.r*.38)));}
   if(coin.image&&coin.r>28){
    let img=images.get(coin.image);
    if(!img){img=new Image();img.crossOrigin='anonymous';img.onload=()=>paint();img.src=coin.image;images.set(coin.image,img);}
    if(img.complete&&img.naturalWidth){const size=Math.min(25,coin.r*.4);ctx.drawImage(img,coin.x-size/2,coin.y-coin.r*.62,size,size);}
   }
  }
 }
 function tooltip(coin,x,y){
  const host=document.getElementById('bubble-tooltip');host.hidden=!coin;selected=coin?.id||null;
  if(coin){const value=change(coin);host.innerHTML=`<strong>${esc(coin.name)} · #${coin.rank}</strong><span>${number(coin.last)} USD</span><b class="${value>=0?'positive':'negative'}">${pct(value)} · ${period==='1M'?'30 days':period}</b><small>${chartUrl(coin)?'Open fullscreen chart':'No matching supported exchange market'}</small>`;
   host.style.left=Math.max(4,Math.min(x+12,host.parentElement.clientWidth-230))+'px';host.style.top=Math.max(4,y-75)+'px';}
 }
 function open(){
  if(!snapshot)return;
  const dialog=document.getElementById('market-bubbles');dialog.showModal();
  const ranks=document.getElementById('bubble-ranks');
  if(innerWidth<700&&!ranks.dataset.chosen)ranks.value='50';
  loadPeriod();document.getElementById('bubbles-close').focus();
 }
 async function render(host){
  host.innerHTML='<p class="muted">Loading top-200 snapshot…</p>';
  try{
   const data=await request('/api/market-data/leaders',60000);if(!host.isConnected)return;snapshot=data;
   const gainers=data.coins.filter(c=>c.change24h>0).sort((a,b)=>b.change24h-a.change24h).slice(0,10);
   const losers=data.coins.filter(c=>c.change24h<0).sort((a,b)=>a.change24h-b.change24h).slice(0,10);
   const column=(title,coins)=>`<div><h3>${title}</h3>${coins.map(c=>`<a class="mover-entry" href="${esc(c.url)}" title="${esc(c.name)} · market-cap rank ${c.rank}" target="_blank" rel="noopener noreferrer"><span>${esc(c.symbol)}</span><b class="${c.change24h>0?'positive':'negative'}">${pct(c.change24h)}</b></a>`).join('')||'<p class="muted">None</p>'}</div>`;
   host.innerHTML='<div class="mover-columns">'+column('Gainers',gainers)+column('Losers',losers)+'</div><div class="mover-footer"><button class="open-bubbles" title="Expand top 200 crypto bubbles"><i data-lucide="circle-dot"></i>Bubbles<i data-lucide="maximize-2"></i></button><a href="https://www.coingecko.com/" target="_blank" rel="noopener noreferrer">CoinGecko</a></div><p class="muted">Top '+data.coins.length+' · 24h · '+new Date(data.updated*1000).toLocaleTimeString()+(data.stale?' · stale':'')+'</p>';
   host.querySelector('.open-bubbles').onclick=open;icons();if(document.getElementById('market-bubbles').open)paint();
  }catch{if(host.isConnected)host.innerHTML='<p class="muted">Top-200 data unavailable. The collector needs a CoinGecko snapshot; a free Demo API key may be required.</p><a href="https://www.coingecko.com/en/coins/all" target="_blank" rel="noopener noreferrer">Market rankings ↗</a>';}
 }
 window.MarketMovers={configure(options){request=options.request;icons=options.icons;getSources=options.getSources||getSources;
  const dialog=document.getElementById('market-bubbles'),canvas=document.getElementById('bubble-canvas');
  document.getElementById('bubbles-close').onclick=()=>dialog.close();dialog.onclose=()=>{generation++;controllers.forEach(c=>c.abort());tooltip(null);};dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
  document.getElementById('bubble-periods').innerHTML=['1h','1d','1w','1M','1y'].map(p=>`<button data-bubble-period="${p}" aria-pressed="${p===period}">${p}</button>`).join('');
  document.getElementById('bubble-periods').onclick=e=>{const button=e.target.closest('[data-bubble-period]');if(button){period=button.dataset.bubblePeriod;loadPeriod();}};
  document.getElementById('bubble-timeframe').innerHTML=periods.map(p=>`<option value="${p}">${p}</option>`).join('');
  document.getElementById('bubble-timeframe').onchange=e=>{period=e.target.value;loadPeriod();};
  document.getElementById('bubble-ranks').add(new Option('1–50','50'),1);
  for(const id of ['bubble-search','bubble-ranks','bubble-size'])document.getElementById(id).addEventListener(id==='bubble-search'?'input':'change',()=>{if(id==='bubble-ranks')document.getElementById(id).dataset.chosen='true';layoutKey='';status();renderList();paint();});
  canvas.onkeydown=e=>{if(e.key==='Enter'){const coin=nodes.find(c=>c.id===selected)||nodes[0],url=coin&&chartUrl(coin);if(url)location.assign(url);}};
  resizeObserver=new ResizeObserver(paint);resizeObserver.observe(canvas);
  canvas.onpointermove=e=>{const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;const coin=nodes.find(c=>Math.hypot(c.x-x,c.y-y)<=c.r);tooltip(coin,x,y);canvas.style.cursor=coin?'pointer':'default';paint();};
  canvas.onpointerleave=()=>{tooltip(null);paint();};
  canvas.onclick=e=>{const r=canvas.getBoundingClientRect(),coin=nodes.find(c=>Math.hypot(c.x-(e.clientX-r.left),c.y-(e.clientY-r.top))<=c.r),url=coin&&chartUrl(coin);if(url)location.assign(url);};
 },render,async open(){
  try{if(!snapshot)snapshot=await request('/api/market-data/leaders',60000);open();}
  catch{document.getElementById('market-bubbles').showModal();document.getElementById('bubbles-status').textContent='Market snapshot unavailable. The public-data collector needs a successful top-200 update.';}
 }};
})();
