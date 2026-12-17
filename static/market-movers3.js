(function(){
 'use strict';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let request,icons,snapshot,nodes=[],selected=null,resizeObserver,layoutKey='',getSources=()=>({}),getInstruments,period='1d',generation=0,loading=0;
 const details=new Map(),detailJobs=new Set(),marketRows=[],loadedExchanges=new Set();let hoverTimer,hideTimer,lastPointer={x:0,y:0},activeCoin=null;
 const trustedIds={bitcoin:'BTC',ethereum:'ETH',solana:'SOL',binancecoin:'BNB',ripple:'XRP',dogecoin:'DOGE',cardano:'ADA',tron:'TRX',avalanche:'AVAX',chainlink:'LINK',sui:'SUI',litecoin:'LTC'};
 const validUrl=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
 function exchangeMatches(source,ticker){const family=source.split('_')[0].toLowerCase(),id=ticker.exchangeId.toLowerCase();const aliases={coinbase:['gdax','coinbase_exchange'],gateio:['gate','gate.io'],mexc:['mxc','mexc'],okx:['okex','okx']};return (aliases[family]||[family]).some(name=>id===name||id.startsWith(name+'_'));}
 const nativeValues=new Map(),controllers=new Set(),images=new Map();
 const periods=['1s','1m','2m','3m','5m','6m','12m','15m','30m','1h','2h','4h','6h','12h','1d','1w','1M','1y'];
 const number=n=>new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(n);
 const pct=n=>Number.isFinite(n)?(n>0?'+':'')+number(n)+'%':'N/A';
 function market(coin){
  const detail=details.get(coin.id)?.detail,sources=getSources();
  const records=[...marketRows,...Object.entries(sources).flatMap(([source,info])=>(info.symbols||[]).map(symbol=>({source,symbol})))];
  for(const record of records){
   const clean=record.symbol.toUpperCase().replace(/\.P$/,'').split(':')[0].replace('/',''),quote=record.quoteAsset||['USDT','USDC','USD','BTC','ETH','EUR'].find(q=>clean.endsWith(q));
   if(!quote)continue;const base=record.baseAsset||clean.slice(0,-quote.length);
   if(base!==coin.symbol.toUpperCase())continue;
   const verified=record.coinGeckoId===coin.id||detail?.tickers?.some(t=>t.base===base&&t.quote===quote&&exchangeMatches(record.source,t));
   if(verified||trustedIds[coin.id]===base)return {source:record.source,symbol:record.symbol};
  }
  return null;
 }
 function destination(coin){return chartUrl(coin)||validUrl(details.get(coin.id)?.detail?.website)||'https://www.coingecko.com/en/coins/'+encodeURIComponent(coin.id);}
 function activate(coin){if(!coin)return;const url=destination(coin);if(url.startsWith('/charts?'))location.assign(url);else window.open(url,'_blank','noopener,noreferrer');}
 async function discoverMarkets(){
  if(!getInstruments)return;
  const groups=window.ExchangeGroups?.groups(getSources())||Object.keys(getSources()).map(id=>({id,name:id}));
  const jobs=groups.filter(group=>!loadedExchanges.has(group.id)).slice(0,8);
  async function worker(){while(jobs.length){const group=jobs.shift();loadedExchanges.add(group.id);try{const rows=await getInstruments(group.id);marketRows.push(...rows.filter(row=>row.source&&row.symbol));}catch{}}}
  await Promise.all([worker(),worker()]);renderList();
 }
 async function enrich(coin,attempt=0){
  if(detailJobs.has(coin.id))return;
  if(!attempt&&details.get(coin.id)?.detail)return;
  detailJobs.add(coin.id);
  try{const body=await request('/api/market-data/coin/'+encodeURIComponent(coin.id),0);details.set(coin.id,body);
   if(selected===coin.id){tooltip(coin,lastPointer.x,lastPointer.y,false);renderList();}
   if(body.pending&&attempt<4&&selected===coin.id)setTimeout(()=>{if(selected===coin.id)enrich(coin,attempt+1);},3000);
  }catch{details.set(coin.id,{pending:false,unavailable:true});}
  finally{detailJobs.delete(coin.id);}
 }
 function chartUrl(coin){const pair=market(coin);return pair?'/charts?'+new URLSearchParams({...pair,timeframe:period,fullscreen:'1',layout:'1'}):null;}
 function change(coin){
  const cached=nativeValues.get(coin.id+':'+period);
  if(cached&&Date.now()-cached.at<60000)return cached.value;
  return coin.performance?.[period]??(period==='1d'?coin.change24h:null);
 }
 function visibleCoins(){
  const term=document.getElementById('bubble-search').value.trim().toLowerCase(),ranks=document.getElementById('bubble-ranks').value;
  const bounds=ranks.split('-').map(Number);
  return (snapshot?.coins||[]).filter(c=>c.rank<=1000&&c.rank>=bounds[0]&&c.rank<=bounds[1]&&(!term||(c.symbol+' '+c.name).toLowerCase().includes(term))).map(c=>({...c,change:change(c),bubbleWeight:document.getElementById('bubble-size').value==='cap'?c.marketCap:Math.abs(change(c)||0)}));
 }
 function status(){
  const coins=visibleCoins(),available=coins.filter(c=>Number.isFinite(c.change)).length;
  document.getElementById('bubbles-status').textContent=`${available}/${coins.length} values · ${period==='1M'?'30 days':period} · ${loading?'Loading exchange history ('+loading+' remaining) · ':''}CoinGecko ranking / exchange candle changes · snapshot ${new Date(snapshot.updated*1000).toLocaleString()}${snapshot.stale?' · stale':''}${available<coins.length?' · grey = unavailable history':''}`;
 }
 function renderList(){
  document.getElementById('bubble-list').innerHTML='<details><summary>All markets</summary><div>'+visibleCoins().map(c=>{const url=destination(c),native=url.startsWith('/charts?');return `<a href="${esc(url)}" ${native?'':'target="_blank" rel="noopener noreferrer"'} title="${native?'Open our chart':details.get(c.id)?.detail?.website?'Open official website':'Open coin details on CoinGecko'}">#${c.rank} ${esc(c.name)} <span class="${Number.isFinite(c.change)?c.change>=0?'positive':'negative':''}">${pct(c.change)}</span></a>`;}).join('')+'</div></details>';
 }
 async function loadPeriod(){
  const epoch=++generation;controllers.forEach(c=>c.abort());controllers.clear();loading=0;layoutKey='';
  for(const [key,value] of nativeValues)if(Date.now()-value.at>300000)nativeValues.delete(key);
  document.querySelectorAll('[data-bubble-period]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.bubblePeriod===period)));
  document.getElementById('bubble-timeframe').value=period;
  const jobs=visibleCoins().filter(c=>change(c)===null&&market(c)&&!['1M','1y'].includes(period));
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
  if(!coins.length||width<10||height<10)return [];
  const sorted=coins.map(c=>c.bubbleWeight).filter(n=>n>0).sort((a,b)=>a-b),reference=sorted[Math.floor(sorted.length/2)]||1;
  const circles=coins.map(c=>({...c,r:Math.sqrt(Math.max(.55,Math.min(9,c.bubbleWeight/reference)))*22+2})).sort((a,b)=>b.r-a.r||a.rank-b.rank);
  window.d3.packSiblings(circles);
  const left=Math.min(...circles.map(c=>c.x-c.r)),right=Math.max(...circles.map(c=>c.x+c.r)),top=Math.min(...circles.map(c=>c.y-c.r)),bottom=Math.max(...circles.map(c=>c.y+c.r));
  const sx=(width-16)/(right-left),sy=(height-16)/(bottom-top),scale=Math.min(sx,sy);
  return circles.map(c=>({...c,x:(width-(right-left)*scale)/2+(c.x-left)*scale,y:(height-(bottom-top)*scale)/2+(c.y-top)*scale,r:(c.r-.35)*scale}));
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
   if(coin.r>30){ctx.font='9px Arial';ctx.fillStyle='#b7c8cf';ctx.fillText('#'+coin.rank,coin.x,coin.y+coin.r*.84);}
   if(coin.image&&coin.r>28){
    let img=images.get(coin.image);
    if(!img){img=new Image();img.crossOrigin='anonymous';img.onload=()=>paint();img.src=coin.image;images.set(coin.image,img);}
    if(img.complete&&img.naturalWidth){const size=Math.min(25,coin.r*.4);ctx.drawImage(img,coin.x-size/2,coin.y-coin.r*.62,size,size);}
   }
  }
 }
 function tooltip(coin,x,y){
  const host=document.getElementById('bubble-tooltip');host.hidden=!coin;selected=coin?.id||null;
  if(coin){const value=change(coin),fmt=n=>Number.isFinite(n)?number(n):'—',body=details.get(coin.id),d=body?.detail||{},m=d.metrics||{};
   const fields=[['Symbol',coin.symbol],['Market-cap rank',coin.rank],['Price (USD)',fmt(coin.last)],['Market cap',fmt(coin.marketCap)],['Circulating coins',fmt(coin.circulatingSupply)],['Total supply',fmt(coin.totalSupply)],['Maximum supply',fmt(coin.maxSupply)],['24h volume',fmt(coin.volume24h)],['Fully diluted valuation',fmt(coin.fdv??m.fully_diluted_valuation)],['24h high',fmt(coin.high24h??m.high_24h)],['24h low',fmt(coin.low24h??m.low_24h)],['All-time high',fmt(coin.ath??m.ath)],['From all-time high',pct(coin.athChangePct??m.ath_change_percentage)],['All-time high date',coin.athDate||d.athDate||'—'],['All-time low',fmt(coin.atl??m.atl)],['From all-time low',pct(coin.atlChangePct??m.atl_change_percentage)],['All-time low date',coin.atlDate||d.atlDate||'—'],['24h cap change',pct(coin.capChangePct24h??m.market_cap_change_percentage_24h)],...['1h','1d','1w','2w','1M','200d','1y'].map(p=>[p+' price change',pct(coin.performance?.[p]??({'1d':m.price_change_percentage_24h,'1w':m.price_change_percentage_7d,'2w':m.price_change_percentage_14d,'1M':m.price_change_percentage_30d,'200d':m.price_change_percentage_200d,'1y':m.price_change_percentage_1y}[p]))]),['Genesis date',d.genesisDate||'—'],['Hash algorithm',d.hashAlgorithm||'—'],['Positive sentiment',pct(d.sentimentUp)],['Negative sentiment',pct(d.sentimentDown)],['Watchlists',fmt(d.watchlists)],['Categories',d.categories?.join(', ')||'—'],['Networks',Object.keys(d.platforms||{}).join(', ')||'—'],['Exchanges',(Array.from(new Set((d.tickers||[]).map(t=>t.exchange))).join(', '))||(body?.pending?'Loading…':'Unavailable')],['Pairs',(d.tickers||[]).slice(0,12).map(t=>t.base+'/'+t.quote).join(', ')||'—'],['Provider update',coin.providerUpdated||new Date(snapshot.updated*1000).toLocaleString()],['Metadata update',d.updated?new Date(d.updated*1000).toLocaleString():'—']];
   activeCoin=coin;const omitted=new Set(['All-time low','From all-time low','All-time low date','2w price change','Networks','Exchanges','Pairs','Provider update','Metadata update']);
   const markets=(d.tickers||[]).slice(0,16).map(t=>`<li>${esc(t.exchange)} · ${esc(t.base)}/${esc(t.quote)}</li>`).join('');
   host.innerHTML=`<section class="bubble-stats-panel"><strong>${esc(coin.name)} · #${coin.rank}</strong><b class="${value>=0?'positive':'negative'}">${pct(value)} · ${period==='1M'?'30 days':period}</b><dl>${fields.filter(([label])=>!omitted.has(label)).map(([label,v])=>`<dt>${esc(label)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></section><section class="bubble-info-panel"><h3>About ${esc(coin.name)}</h3><p>${esc(d.description||(body?.pending?'Loading coin details…':'Description unavailable from the provider.'))}</p>${d.categories?.length?'<p>'+esc(d.categories.join(', '))+'</p>':''}<h3>Available markets</h3>${markets?'<ul>'+markets+'</ul>':'<p>'+esc(body?.pending?'Loading exchange listings…':'Exchange listings unavailable from the provider.')+'</p>'}${validUrl(d.website)?'<a href="'+esc(validUrl(d.website))+'" target="_blank" rel="noopener noreferrer">Official website ↗</a>':''}</section>`;
   const chartButton=document.getElementById('bubbles-chart');if(chartButton){chartButton.disabled=!chartUrl(coin);chartButton.title=chartUrl(coin)?'Open '+coin.symbol+' in Charts':'No verified native chart for '+coin.symbol;}
   const width=host.parentElement.clientWidth,height=host.parentElement.clientHeight;
   let left=coin.x+coin.r+18;if(left+host.offsetWidth>width-4)left=coin.x-coin.r-host.offsetWidth-18;
   host.style.left=Math.max(4,Math.min(left,width-host.offsetWidth-4))+'px';host.style.top=Math.max(4,Math.min(y-70,height-host.offsetHeight-4))+'px';}
 }
 function open(){
  if(!snapshot)return;
  const dialog=document.getElementById('market-bubbles');dialog.showModal();
  const ranks=document.getElementById('bubble-ranks');
  if(!ranks.value)ranks.value='1-100';
  activeCoin=null;discoverMarkets();loadPeriod();const chartButton=document.getElementById('bubbles-chart');chartButton.disabled=!visibleCoins().some(c=>chartUrl(c));document.getElementById('bubbles-close').focus();
 }
 async function render(host){
  const heading=host.closest('.sidebar-module')?.querySelector('h2');
  if(heading&&!heading.querySelector('.open-bubbles')){const button=document.createElement('button');button.className='open-bubbles';button.type='button';button.title='Expand ranked crypto bubbles';button.innerHTML='<i data-lucide="circle-dot"></i>Bubbles<i data-lucide="maximize-2"></i>';button.onclick=()=>window.MarketMovers.open();heading.append(button);icons();}
  host.innerHTML='<p class="muted">Loading market snapshot…</p>';
  try{
   const data=await request('/api/market-data/leaders?universe=1250',60000);if(!host.isConnected)return;snapshot=data;
   const gainers=data.coins.filter(c=>c.change24h>0).sort((a,b)=>b.change24h-a.change24h).slice(0,10);
   const losers=data.coins.filter(c=>c.change24h<0).sort((a,b)=>a.change24h-b.change24h).slice(0,10);
   const column=(title,coins)=>`<div><h3>${title}</h3>${coins.map(c=>`<a class="mover-entry" href="${esc(c.url)}" title="${esc(c.name)} · market-cap rank ${c.rank}" target="_blank" rel="noopener noreferrer"><span>${esc(c.symbol)}</span><b class="${c.change24h>0?'positive':'negative'}">${pct(c.change24h)}</b></a>`).join('')||'<p class="muted">None</p>'}</div>`;
   host.innerHTML='<div class="mover-columns">'+column('Gainers',gainers)+column('Losers',losers)+'</div><div class="mover-footer"><a href="https://www.coingecko.com/" target="_blank" rel="noopener noreferrer">CoinGecko</a><span class="muted">Top '+data.coins.length+' · 24h · '+new Date(data.updated*1000).toLocaleTimeString()+(data.stale?' · stale':'')+'</span></div>';
   icons();if(document.getElementById('market-bubbles').open)paint();
  }catch{if(host.isConnected)host.innerHTML='<p class="muted">Market-ranking data unavailable. The collector needs a CoinGecko snapshot; a free Demo API key may be required.</p><a href="https://www.coingecko.com/en/coins/all" target="_blank" rel="noopener noreferrer">Market rankings ↗</a>';}
 }
 window.MarketMovers={configure(options){request=options.request;icons=options.icons;getSources=options.getSources||getSources;getInstruments=options.getInstruments;
  const dialog=document.getElementById('market-bubbles'),canvas=document.getElementById('bubble-canvas');
  const back=document.getElementById('bubbles-close');back.innerHTML='<i data-lucide="arrow-left"></i>Back to Dashboard';back.title='Back to Dashboard';back.setAttribute('aria-label','Back to Dashboard');
  back.insertAdjacentHTML('beforebegin','<button id="bubbles-chart" class="bubble-open-chart"><i data-lucide="chart-candlestick"></i>Open Charts</button><button id="bubbles-fullscreen" title="Enter full screen" aria-label="Enter full screen"><i data-lucide="maximize"></i></button>');
  document.getElementById('bubbles-chart').onclick=()=>{const coin=activeCoin||visibleCoins().find(c=>chartUrl(c)),url=coin&&chartUrl(coin);if(url)location.assign(url);};
  let ownFullscreen=false;
  const full=document.getElementById('bubbles-fullscreen');full.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else{await document.documentElement.requestFullscreen();ownFullscreen=true;}}catch{full.title='Browser full screen is unavailable';}};
  document.addEventListener('fullscreenchange',()=>{const on=!!document.fullscreenElement;dialog.classList.toggle('is-browser-fullscreen',on);if(!on)ownFullscreen=false;full.innerHTML='<i data-lucide="'+(on?'minimize':'maximize')+'"></i>';full.title=on?'Exit full screen':'Enter full screen';full.setAttribute('aria-label',full.title);icons();});
  back.onclick=()=>dialog.close();dialog.onclose=()=>{if(ownFullscreen&&document.fullscreenElement)document.exitFullscreen().catch(()=>{});generation++;controllers.forEach(c=>c.abort());tooltip(null);};dialog.onclick=e=>{const r=dialog.getBoundingClientRect();if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();};
  document.getElementById('bubble-periods').innerHTML=['1h','1d','1w','1M','1y'].map(p=>`<button data-bubble-period="${p}" aria-pressed="${p===period}">${p}</button>`).join('');
  document.getElementById('bubble-periods').onclick=e=>{const button=e.target.closest('[data-bubble-period]');if(button){period=button.dataset.bubblePeriod;loadPeriod();}};
  document.getElementById('bubble-timeframe').innerHTML=periods.map(p=>`<option value="${p}">${p}</option>`).join('');
  document.getElementById('bubble-timeframe').onchange=e=>{period=e.target.value;loadPeriod();};
  const ranks=document.getElementById('bubble-ranks');ranks.replaceChildren();
  for(let start=1;start<=901;start+=100){const end=start+99;ranks.add(new Option(start+'–'+end,start+'-'+end));}ranks.value='1-100';
  dialog.setAttribute('aria-label','Cryptocurrency performance by market-cap rank');
  for(const id of ['bubble-search','bubble-ranks','bubble-size'])document.getElementById(id).addEventListener(id==='bubble-search'?'input':'change',()=>{if(id==='bubble-ranks'){document.getElementById(id).dataset.chosen='true';loadPeriod();return;}layoutKey='';status();renderList();paint();});
  canvas.onkeydown=e=>{if(e.key==='Enter')activate(nodes.find(c=>c.id===selected)||nodes[0]);};
  resizeObserver=new ResizeObserver(paint);resizeObserver.observe(canvas);
  canvas.onpointermove=e=>{const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;const coin=nodes.find(c=>Math.hypot(c.x-x,c.y-y)<=c.r);lastPointer={x,y};clearTimeout(hoverTimer);tooltip(coin,x,y);if(coin)hoverTimer=setTimeout(()=>enrich(coin),350);canvas.style.cursor=coin?'pointer':'default';paint();};
  const tip=document.getElementById('bubble-tooltip');tip.onpointerenter=()=>clearTimeout(hideTimer);tip.onpointerleave=()=>{tooltip(null);paint();};
  canvas.onpointerleave=()=>{clearTimeout(hoverTimer);hideTimer=setTimeout(()=>{tooltip(null);paint();},180);};
  canvas.onclick=e=>{const r=canvas.getBoundingClientRect(),coin=nodes.find(c=>Math.hypot(c.x-(e.clientX-r.left),c.y-(e.clientY-r.top))<=c.r);activate(coin);};
 },render,async open(){
  try{if(!snapshot)snapshot=await request('/api/market-data/leaders?universe=1250',60000);open();}
  catch{document.getElementById('market-bubbles').showModal();document.getElementById('bubbles-status').textContent='Market snapshot unavailable. The public-data collector needs a successful market-ranking update.';}
 }};
})();
