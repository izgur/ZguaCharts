(function(){
 'use strict';
 const KEY='zgua-market-workspace-v3',DEFAULT_SYMBOLS=['BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT','XRPUSDT','DOGEUSDT','ADAUSDT','TRXUSDT','AVAXUSDT','LINKUSDT','SUIUSDT','LTCUSDT'];
 const DEFAULT_METRICS=['funding','longshort','stablecoins','spotperp','sentiment','oi','iv','basis'];
 const TYPES=['overlay','price','panels','performance','sources'],SIDEBAR=['movers','watchlist','alerts','indices','research','performance'];
 const uid=()=>Math.random().toString(36).slice(2,11),unique=rows=>[...new Set(rows)];
 function defaultRow(type='overlay'){return {id:uid(),type,sync:false,symbol:'BTCUSDT',source:'bybit',interval:'4h',days:30,height:210,metrics:['price','oi','funding']};}
 const CHANGE_PERIODS={'1h':3600,'4h':14400,'24h':86400,'7d':604800,'30d':2592000};
 function explorerUrl(row){return '/community/market-data#'+new URLSearchParams({metrics:(row.metrics||['price']).join(','),symbol:row.symbol||'BTCUSDT',interval:['1h','4h','1d'].includes(row.interval)?row.interval:'1d',days:String(row.days??30),view:row.type==='overlay'?'overlay':'panels'});}
 function defaultWorkspace(name='My layout'){return {id:uid(),name,headerSymbols:[...DEFAULT_SYMBOLS],headerRows:2,headerLayoutVersion:2,metricDefaultsVersion:0,pinOptions:{},metricIds:[...DEFAULT_METRICS],metricSymbol:'BTCUSDT',columns:1,sidebar:['watchlist','movers','alerts','indices','research'],sidebarDefaultsVersion:1,rows:[defaultRow(),defaultRow('price')]};}
 function pinSettings(workspace,symbol){const input=workspace.pinOptions?.[symbol];return {source:typeof input?.source==='string'&&/^[a-z0-9_]{1,32}$/.test(input.source)?input.source:'bybit',period:Object.hasOwn(CHANGE_PERIODS,input?.period)?input.period:'24h'};}
 function normalize(raw){
  if(!raw||!Array.isArray(raw.items)||!raw.items.length){const first=defaultWorkspace();return {version:1,active:first.id,items:[first]};}
  const seen=new Set();const items=raw.items.slice(0,8).map(item=>{
   item=item&&typeof item==='object'?item:{};const base=defaultWorkspace();
   const id=typeof item.id==='string'&&/^[a-zA-Z0-9_-]{1,40}$/.test(item.id)&&!seen.has(item.id)?item.id:uid();seen.add(id);
   return {...base,id,name:typeof item.name==='string'?item.name.slice(0,48)||'Workspace':base.name,
    headerSymbols:Array.isArray(item.headerSymbols)?unique(item.headerSymbols.filter(s=>typeof s==='string'&&/^[A-Za-z0-9_:@./^=-]{1,96}$/.test(s))).slice(0,36):base.headerSymbols,
    headerRows:item.headerLayoutVersion===2&&[1,2,3].includes(item.headerRows)?item.headerRows:item.headerRows===3?3:2,headerLayoutVersion:2,
    pinOptions:Object.fromEntries((Array.isArray(item.headerSymbols)?item.headerSymbols:DEFAULT_SYMBOLS).filter(s=>typeof s==='string'&&/^[A-Za-z0-9_:@./^=-]{1,96}$/.test(s)).slice(0,36).map(s=>[s,pinSettings(item,s)])),columns:item.columns===2?2:1,
    metricIds:Array.isArray(item.metricIds)?unique(item.metricIds.filter(s=>typeof s==='string'&&s!=='price'&&/^[a-z]{1,20}$/.test(s))).slice(0,24):base.metricIds,
    metricDefaultsVersion:item.metricDefaultsVersion===2?2:0,
    metricSymbol:['BTCUSDT','ETHUSDT'].includes(item.metricSymbol)?item.metricSymbol:'BTCUSDT',
    sidebar:Array.isArray(item.sidebar)?item.sidebarDefaultsVersion===1?unique(item.sidebar.filter(s=>SIDEBAR.includes(s))):unique(['watchlist','movers','alerts',...item.sidebar.filter(s=>SIDEBAR.includes(s)&&s!=='performance')]):base.sidebar,sidebarDefaultsVersion:1,moversVersion:1,indicesVersion:1,alertsVersion:1,
    rows:Array.isArray(item.rows)?item.rows.slice(0,24).filter(r=>r&&TYPES.includes(r.type)).map(r=>({...defaultRow(r.type),
     symbol:typeof r.symbol==='string'&&/^[A-Za-z0-9_:@./^=-]{1,96}$/.test(r.symbol)?r.symbol:'BTCUSDT',
     source:typeof r.source==='string'&&/^[a-z0-9_]{1,32}$/.test(r.source)?r.source:'bybit',
     interval:['1m','5m','15m','1h','4h','1d','1w','1M','1y'].includes(r.interval)?r.interval:'4h',
     sync:r.sync===true,days:[0,7,30,90,180,365,730,1825].includes(r.days)?r.days:30,height:Math.max(180,Math.min(650,Number(r.height)||280)),
     metrics:Array.isArray(r.metrics)?unique(r.metrics.filter(m=>typeof m==='string'&&/^[a-z]{1,20}$/.test(m))).slice(0,8):['price','oi','funding']
    })):base.rows};
  });return {version:1,active:items.some(w=>w.id===raw.active)?raw.active:items[0].id,items};
 }
 if(typeof module!=='undefined'&&module.exports){module.exports={normalize,defaultWorkspace,DEFAULT_SYMBOLS,DEFAULT_METRICS,explorerUrl};return;}
 const $=id=>document.getElementById(id),safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const icons=()=>window.lucide?.createIcons(),ic=name=>`<i data-lucide="${name}" aria-hidden="true"></i>`;
 const palette=['#62cdb5','#8cbdf2','#edcb68','#ee8c9f','#c4a4e4','#aacb80','#e8a679','#7ad0df'];
 const chartUrl=row=>'/charts?'+new URLSearchParams({source:row.source||'bybit',symbol:row.symbol,timeframe:row.interval||'4h',layout:'1'});
 const number=(v,unit='')=>!Number.isFinite(v)?'—':new Intl.NumberFormat(undefined,{maximumFractionDigits:unit.includes('%')?6:Math.abs(v)>0&&Math.abs(v)<.001?12:Math.abs(v)<1?6:2,notation:Math.abs(v)>=1e7?'compact':'standard'}).format(v)+(unit.includes('%')?'%':unit&&unit!=='ratio'&&unit!=='0-100'?' '+unit:'');
 const percent=v=>Number.isFinite(v)?new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(v)+'%':'—';
 let pinSort=null;
 const pinColumns=[['symbol','Symbol'],['last','Last'],['1h','1h'],['4h','4h'],['24h','1d'],['7d','1w']];
 const priceHead=()=>pinColumns.map(([key,label])=>`<span role="columnheader" aria-sort="${pinSort?.key===key?(pinSort.descending?'descending':'ascending'):'none'}"><button data-pin-sort="${key}" title="Sort by ${label}">${label}${pinSort?.key===key?ic(pinSort.descending?'chevron-down':'chevron-up'):''}</button></span>`).join('');
 const changeCells=q=>['1h','4h','24h','7d'].map(period=>{const v=q?.changes?.[period]??(period==='24h'?q?.change24h:null);return `<small class="${v>0?'positive':v<0?'negative':''}">${percent(v)}</small>`;}).join('');
 const option=(value,label,selected)=>`<option value="${safe(value)}" ${String(selected)===String(value)?'selected':''}>${safe(label)}</option>`;
 let catalogue,config={},account=null,model,editing=false,epoch=0,saveTimer,saveChain=Promise.resolve(),searchTimer,searchSeq=0;
 let quoteSnapshot=null,metricSnapshots=new Map(),observer,expanded=null,hoverTimer,hideTimer,infoToken=0,tickerPaused=false,scrollDirection=1,tickerLast=0;
 const runtimes=new Map(),cache=new Map(),pending=new Map(),queue=[],pinQuotes=new Map();let running=0;
 let sharedRange=null,rangeLink=false,rangeFrame=0,pendingSharedRange=null,rangeLeader=null;
 function timelineValue(index,times){const i=Math.max(0,Math.min(times.length-2,Math.floor(index)));return times[i]+(index-i)*(times[i+1]-times[i]);}
 function timelineIndex(time,times){let low=0,high=times.length-1;while(low<high){const mid=Math.ceil((low+high)/2);if(times[mid]<=time)low=mid;else high=mid-1;}const i=Math.min(low,times.length-2);return i+(time-times[i])/(times[i+1]-times[i]);}
 function linkedItems(){return [...runtimes.values()].filter(rt=>rt.row.sync).flatMap(rt=>rt.charts).filter(item=>item.lines.some(line=>line.values.size>1));}
 function sharedTimes(){return unique(linkedItems().flatMap(item=>item.lines.flatMap(line=>line.sourceData.filter(p=>Number.isFinite(p.value)||Number.isFinite(p.close)).map(p=>p.time)))).sort((a,b)=>a-b);}
 function boundedRange(range){
  const histories=linkedItems().flatMap(item=>item.lines.map(line=>line.sourceData?.filter(p=>Number.isFinite(p.value)||Number.isFinite(p.close))).filter(data=>data?.length>1));
  if(!histories.length)return range;
  const from=Math.max(...histories.map(data=>data[0].time)),to=Math.min(...histories.map(data=>data.at(-1).time));
  if(to<=from)return range;
  const coarsest=Math.max(...histories.map(data=>{const steps=data.slice(1).map((p,i)=>p.time-data[i].time).filter(n=>n>0).sort((a,b)=>a-b);return steps[Math.floor(steps.length/2)]||0;}));
  const minimum=Math.min(to-from,coarsest*6);
  const width=Math.min(Math.max(range.to-range.from,minimum),to-from),left=Math.max(from,Math.min((range.from+range.to-width)/2,to-width));
  return {from:left,to:left+width};
 }
 function setSharedRange(item,range,times=sharedTimes()){
  if(!item.lines.some(line=>line.values.size>1))return;
  const key=times.join(',');
  for(const target of item.lines){const data=target.sourceData;if(!data?.length||target.gridKey===key)continue;const points=new Map(data.map(p=>[p.time,p]));
   target.line.setData(times.map(time=>points.get(time)||{time}));
   target.gridKey=key;
  }
  const logical={from:timelineIndex(range.from,times),to:timelineIndex(range.to,times)};
  const old=item.chart.timeScale().getVisibleLogicalRange();
  if(!old||Math.abs(old.from-logical.from)>.00001||Math.abs(old.to-logical.to)>.00001)item.chart.timeScale().setVisibleLogicalRange(logical);
 }
 function shareRange(item,range){
  if(rangeLink||!item.rt.row.sync||linkedItems().length<2)return;
  if(rangeLeader&&!linkedItems().includes(rangeLeader))rangeLeader=null;
  if(rangeLeader&&item!==rangeLeader)return;
  if(!range||!(range.to>range.from))return;
  const times=sharedTimes();if(times.length<2)return;
  pendingSharedRange=boundedRange({from:timelineValue(range.from,times),to:timelineValue(range.to,times)});
  if(rangeFrame)return;
  // Range callbacks precede the library's cached getter update; commit after it settles.
  rangeFrame=requestAnimationFrame(()=>{rangeFrame=0;if(linkedItems().length<2)return;sharedRange=boundedRange(pendingSharedRange);rangeLink=true;
   try{const width=Math.max(78,...linkedItems().map(other=>other.chart.priceScale('right').width())),grid=sharedTimes();
    for(const other of linkedItems()){other.chart.applyOptions({rightPriceScale:{minimumWidth:width}});setSharedRange(other,sharedRange,grid);}
   }finally{rangeLink=false;}
  });
 }
 function compactRows(){for(const rt of runtimes.values()){
  const heading=rt.element.querySelector('.row-heading'),controls=rt.element.querySelector('.row-controls');
  const chartLink=heading.querySelector('.real-chart-link');if(chartLink&&rt.row.type!=='price'){chartLink.href=explorerUrl(rt.row);chartLink.dataset.datasetRow=rt.row.id;chartLink.title='Expand selected datasets';chartLink.innerHTML=ic('chart-no-axes-combined')+'Open Chart'+ic('maximize-2');}
  if(!['performance','sources'].includes(rt.row.type)&&!heading.querySelector('[data-row-sync]')){const label=document.createElement('label');label.className='chart-sync-control';label.title='Synchronize scrolling and zooming with other checked charts';const input=document.createElement('input');input.type='checkbox';input.setAttribute('data-row-sync','');input.checked=rt.row.sync===true;label.append(input,document.createTextNode('Sync'));heading.querySelector('.commands').prepend(label);}
  if(controls){heading.insertBefore(controls,heading.querySelector('.commands'));}
  const legend=rt.element.querySelector('.row-metrics legend');if(legend){legend.parentElement.setAttribute('aria-label','Datasets');legend.remove();}
 }}
 const current=()=>model.items.find(w=>w.id===model.active),metric=id=>catalogue.metrics.find(m=>m.id===id);
 function drain(){while(running<2&&queue.length){const job=queue.shift();running++;job.run().then(job.resolve,job.reject).finally(()=>{running--;drain();});}}
 function request(url,ttl=60000){
  const saved=cache.get(url);if(saved&&Date.now()-saved.time<ttl)return Promise.resolve(saved.value);
  if(pending.has(url))return pending.get(url);
  if(queue.length>=64)return Promise.reject(new Error('Workspace requests are busy. Retry shortly.'));
  const promise=new Promise((resolve,reject)=>{queue.push({resolve,reject,run:async()=>{
   const response=await fetch(url,{signal:AbortSignal.timeout(25000)}),value=await response.json();if(!response.ok)throw new Error(value.error||'Data unavailable');
   cache.set(url,{time:Date.now(),value});while(cache.size>48)cache.delete(cache.keys().next().value);return value;
  }});drain();}).finally(()=>pending.delete(url));pending.set(url,promise);return promise;
 }
 const seriesRequest=(id,symbol,interval,days)=>request('/api/market-data/series?'+new URLSearchParams({metric:id,symbol,interval,days}));
 function storageKey(){return account?.user?'account:'+account.user.id+':'+KEY:KEY;}
 function localSave(){try{localStorage.setItem(storageKey(),JSON.stringify(model));return true;}catch{$('workspace-save-state').textContent='Device storage unavailable; layout is not saved.';return false;}}
 function changed(){const saved=localSave();if(saved){$('workspace-save-state').textContent=account?.user?'Saving workspace...':'Saved on this device';if(account?.user)try{if(!localStorage.getItem(storageKey()+':pending'))localStorage.setItem(storageKey()+':pending',JSON.stringify({base:account.profile?.[KEY]??null}));}catch{}}
  clearTimeout(saveTimer);saveTimer=setTimeout(()=>{const snapshot=JSON.stringify(model);saveChain=saveChain.catch(()=>{}).then(async()=>{
   if(!account?.user)return;
   try{const fresh=await request('/api/account/session',0);if(fresh.user?.id!==account.user.id)throw new Error('Account changed');if((fresh.profile?.[KEY]??null)!==(account.profile?.[KEY]??null))throw new Error('Workspace changed in another session');
    const response=await fetch('/api/account/profile',{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':fresh.csrf},body:JSON.stringify({revision:fresh.revision,profile:{...fresh.profile,[KEY]:snapshot}}),signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error('Account sync unavailable');account.profile={...fresh.profile,[KEY]:snapshot};if(JSON.stringify(model)===snapshot)try{localStorage.removeItem(storageKey()+':pending');}catch{}$('workspace-save-state').textContent='Saved to account';
   }catch{$('workspace-save-state').textContent='Saved on this device · account sync unavailable';}
  });},650);}
 function sourceLink(id,symbol){const row=metric(id);if(id==='price')return 'https://www.bybit.com/trade/usdt/'+encodeURIComponent(symbol);if(id==='iv')return 'https://www.deribit.com/statistics/'+(symbol==='ETHUSDT'?'ETH':'BTC')+'/volatility-index';return row?.chartUrl||'/community/market-data';}
 function exchangeOptions(selected){return ExchangeGroups.groups(config.sources).map(g=>option(g.id,g.name,ExchangeGroups.representative(config.sources,selected))).join('');}
 async function exchangeInstruments(source){
  const rows=[];
  for(const id of ExchangeGroups.members(config.sources,source))try{
   if(!instruments.has(id))instruments.set(id,(await request('/api/market/instruments?'+new URLSearchParams({source:id}),600000)).instruments||[]);
   rows.push(...instruments.get(id).map(row=>({...row,displaySymbol:String(row.displaySymbol||row.symbol).toUpperCase(),source:row.source||id})));
  }catch{/* Other market types on this exchange may still be available. */}
  return rows;
 }
 function menu(open){$('workspace-menu').hidden=!open;$('workspace-logo').setAttribute('aria-expanded',String(open));}
 function rebuild(){
  closeExpanded(false);closeInfo();epoch++;observer?.disconnect();for(const rt of runtimes.values())destroyRuntime(rt);runtimes.clear();
  const w=current();document.documentElement.style.setProperty('--row-columns',w.columns);document.body.classList.toggle('workspace-editing',editing);$('workspace-editor').hidden=!editing;$('workspace-edit').setAttribute('aria-pressed',String(editing));$('workspace-edit').innerHTML=ic(editing?'check':'sliders-horizontal')+(editing?'Done':'Customize');
  $('workspace-select').innerHTML=model.items.map(item=>option(item.id,item.name,w.id)).join('');$('workspace-name').value=w.name;$('workspace-columns').value=w.columns;$('workspace-header-rows').value=w.headerRows;$('metric-context').value=w.metricSymbol;
  $('price-pins').innerHTML=w.headerSymbols.map((symbol,i)=>{const settings=pinSettings(w,symbol);return `<span class="pin-chip"><span>${safe(symbol)}</span><select data-pin-exchange="${i}" aria-label="${safe(symbol)} price exchange">${exchangeOptions(settings.source)}</select><select data-pin-period="${i}" aria-label="${safe(symbol)} change period">${Object.keys(CHANGE_PERIODS).map(p=>option(p,p,settings.period)).join('')}</select><button data-pin-left="${i}" aria-label="Move ${safe(symbol)} left">${ic('arrow-left')}</button><button data-pin-remove="${i}" aria-label="Unpin ${safe(symbol)}">${ic('x')}</button></span>`;}).join('');
  $('metric-pins').innerHTML=catalogue.metrics.filter(m=>m.id!=='price'&&(m.integration==='public'||!m.integration&&m.available)).map(m=>`<span class="metric-option"><label><input type="checkbox" data-metric-pin="${m.id}" ${w.metricIds.includes(m.id)?'checked':''}>${safe(m.name)}</label></span>`).join('');
  $('metric-api-pins').innerHTML=catalogue.metrics.filter(m=>m.integration==='api-key').map(m=>`<span class="metric-option"><label><input type="checkbox" data-metric-pin="${m.id}" ${w.metricIds.includes(m.id)?'checked':''} ${m.available?'':'disabled'}>${safe(m.name)}</label><small>${m.available?'API key connected':'Free Coinalyze API key required'}</small></span>`).join('');
  $('sidebar-pins').innerHTML=SIDEBAR.map(id=>`<label><input type="checkbox" data-sidebar-pin="${id}" ${w.sidebar.includes(id)?'checked':''}>${safe({movers:'Crypto movers',watchlist:'Watchlist',alerts:'Alerts',indices:'Market indices',research:'Research Workspaces',performance:'Performance'}[id])}</label>`).join('');
  renderMetricStrip();renderSidebar();renderTicker();
  $('workspace-rows').innerHTML=w.rows.map(rowHTML).join('');
  $('workspace-add-row').disabled=w.rows.length>=24;
  observer=new IntersectionObserver(entries=>{for(const entry of entries){const rt=runtimes.get(entry.target.dataset.rowId);if(!rt)continue;rt.visible=entry.isIntersecting;clearTimeout(rt.unloadTimer);if(rt.visible&&!rt.loaded)loadRow(rt);else if(!rt.visible)rt.unloadTimer=setTimeout(()=>{
   if(rt.visible||expanded?.rt===rt||!rt.charts.length)return;rt.savedRange=rt.charts[0].chart.timeScale().getVisibleRange();const host=rt.element.querySelector('.row-content');host.style.minHeight=host.offsetHeight+'px';destroyRuntime(rt);rt.loaded=false;host.innerHTML='<div class="row-chart empty">Chart resumes when visible</div>';
  },30000);}}, {rootMargin:'120px'});
  for(const row of w.rows){const element=$('workspace-rows').querySelector(`[data-row-id="${row.id}"]`),rt={row,element,charts:[],visible:false,loaded:false,busy:false,token:0};runtimes.set(row.id,rt);observer.observe(element);}
  for(const select of document.querySelectorAll('[data-pin-exchange]'))select.innerHTML=exchangeOptions(pinSettings(w,w.headerSymbols[Number(select.dataset.pinExchange)]).source);
  compactRows();icons();refreshHeader();
 }
 function renderTicker(){const w=current(),host=$('ticker-track');host.classList.toggle('multi-row',w.headerRows>1);host.style.setProperty('--ticker-rows',w.headerRows);const quotes=new Map((quoteSnapshot?.quotes||[]).map(q=>[q.symbol,q]));
  const rows=w.headerSymbols.map(symbol=>{const settings=pinSettings(w,symbol);return {symbol,settings,q:pinQuotes.get(settings.source+':'+symbol)||(settings.source==='bybit'?quotes.get(symbol):null)};});
  if(pinSort)rows.sort((a,b)=>{const value=row=>pinSort.key==='symbol'?row.symbol:pinSort.key==='last'?row.q?.last:row.q?.changes?.[pinSort.key]??(pinSort.key==='24h'?row.q?.change24h:null),x=value(a),y=value(b);if(x==null||y==null)return x==null?(y==null?0:1):-1;return (pinSort.descending?-1:1)*(typeof x==='string'?x.localeCompare(y):x-y);});
  host.innerHTML='<div class="price-table-head" role="row">'+priceHead()+'</div>'+rows.map(({symbol,settings,q})=>`<a class="ticker-item" href="${chartUrl({symbol,source:settings.source,interval:'1h'})}" data-symbol-info="${safe(symbol)}" data-info-source="${settings.source}" title="${safe(symbol)} · ${safe(settings.source)}${q?.stale?' · stale snapshot':''} · open Charts" aria-label="Open ${safe(symbol)} chart"><span class="symbol">${safe(symbol.replace(/USDT$/,''))}</span><strong>${number(q?.last)}</strong>${changeCells(q)}</a>`).join('');icons();
  $('ticker-viewport').setAttribute('aria-label','Pinned cryptocurrency prices');
 }
 function renderMetricStrip(){const w=current();$('workspace-metrics').innerHTML=w.metricIds.filter(id=>metric(id)).map((id,i)=>{const m=metric(id),payload=metricSnapshots.get(w.metricSymbol+':'+id),series=payload?.series[0],last=series?.data.at(-1);return `<button class="metric-tile ${m.available?'':'external-metric'}" style="--metric-color:${palette[i%palette.length]}" data-metric-info="${id}" data-context="${w.metricSymbol}"><small>${safe(m.name)}${(['stablecoins','sentiment'].includes(id)||m.collectFromNow)?'':' · '+w.metricSymbol.replace('USDT','')}</small><strong>${m.available?number(last?.value,series?.unit||''):m.reason.includes('key')?'API key required':'External chart'}</strong><span class="metric-meta ${payload?.stale?'stale':''}">${safe(m.sourceName)} · ${!m.available?'Details & source link':payload?payload.stale?'Stale snapshot':new Date(payload.updated*1000).toLocaleTimeString():'Snapshot unavailable'}</span></button>`;}).join('');}
 async function loadPinQuote(symbol,settings){
  const body=await request('/api/candles?'+new URLSearchParams({source:settings.source,symbol,timeframe:'1h',limit:'172',visible_charts:'1'}),60000);
  const rows=(body.candles||[]).filter(c=>Number.isFinite(c.time)&&Number.isFinite(c.close)).sort((a,b)=>a.time-b.time),last=rows.at(-1);
  const changes=Object.fromEntries(['1h','4h','24h','7d'].map(period=>{const target=last?.time-CHANGE_PERIODS[period],baseline=rows.findLast(c=>c.time<=target);return [period,baseline?.close>0&&target-baseline.time<3600?100*(last.close/baseline.close-1):null];}));
  return {symbol,last:last?.close,changes,updated:Date.now()/1000,source:settings.source,stale:last?Date.now()/1000-last.time>10800:true};
 }
 async function refreshHeader(){const w=current(),context=w.id,generation=epoch;
  const bybitPins=w.headerSymbols.filter(s=>pinSettings(w,s).source==='bybit'&&/^[A-Z0-9]{2,24}USDT$/.test(s));
  if(bybitPins.length)try{const payload=await request('/api/market-data/quotes?'+new URLSearchParams({symbols:bybitPins.join(',')}));if(epoch!==generation||current().id!==context)return;quoteSnapshot=payload;renderTicker();renderWatchlist();}catch{if(epoch===generation){quoteSnapshot=null;renderTicker();renderWatchlist();}}
  for(const id of w.metricIds){if(epoch!==generation)return;if(!metric(id)?.available)continue;try{const payload=await seriesRequest(id,w.metricSymbol,'4h',30);if(epoch!==generation)return;metricSnapshots.set(w.metricSymbol+':'+id,payload);renderMetricStrip();}catch{/* Each missing metric retains its explicit unavailable state. */}}
  for(const symbol of w.headerSymbols){if(epoch!==generation)return;const settings=pinSettings(w,symbol);try{const quote=await loadPinQuote(symbol,settings);if(epoch!==generation)return;pinQuotes.set(settings.source+':'+symbol,quote);while(pinQuotes.size>72)pinQuotes.delete(pinQuotes.keys().next().value);renderTicker();renderWatchlist();}catch{/* Missing history stays unavailable rather than substituting another exchange. */}}
 }
 function button(action,label,icon,id){return `<button type="button" data-row-action="${action}" data-id="${id}" aria-label="${label}" title="${label}">${ic(icon)}</button>`;}
 function rowHTML(row){
  const isData=['overlay','panels'].includes(row.type),title={overlay:'Market context',panels:'Dataset panels',price:'Price chart',performance:'Performance',sources:'Browse Data Sources'}[row.type];
  const frames=isData?['1h','4h','1d']:config.sources?.[row.source]?.timeframes||['1m','5m','15m','1h','4h','1d','1w','1M','1y'];
  return `<section class="workspace-row" data-row-id="${row.id}" style="--chart-height:${row.height}px"><div class="row-heading"><h2>${title} <span class="muted">${row.type==='sources'?'':safe(row.symbol)}</span></h2><div class="commands">${row.type==='sources'?'':`<a class="real-chart-link" href="${chartUrl(row)}" title="Open in Charts with indicators">${ic('chart-candlestick')}Charts${ic('arrow-up-right')}</a>`}${button('expand','Expand row','maximize-2',row.id)}${editing?button('up','Move row up','arrow-up',row.id)+button('duplicate','Duplicate row','copy',row.id)+button('delete','Remove row','x',row.id):''}</div></div><div class="row-controls"><label>View<select data-row-field="type">${TYPES.map(type=>option(type,{overlay:'Overlay',price:'Symbol chart',panels:'Separate panels',performance:'Performance',sources:'Data sources'}[type],row.type)).join('')}</select></label>${row.type==='sources'?'':`<label>Symbol<select data-row-field="symbol">${unique([row.symbol,...(isData?['BTCUSDT','ETHUSDT']:current().headerSymbols)]).map(s=>option(s,s,row.symbol)).join('')}</select></label>${!isData?`<label>Exchange<select data-row-field="source">${exchangeOptions(row.source)}</select></label>`:''}${row.type==='performance'?'':`<label>Interval<select data-row-field="interval">${frames.map(frame=>option(frame,frame,row.interval)).join('')}</select></label><label>Period<select data-row-field="days">${[[7,'7 days'],[30,'30 days'],[90,'90 days'],[180,'6 months'],[365,'1 year'],[730,'2 years'],[1825,'5 years'],[0,'All available']].map(([v,n])=>option(v,n,row.days)).join('')}</select></label>`}`}${editing?`<label class="row-resize">Height<input type="range" data-row-field="height" min="180" max="650" step="10" value="${row.height}"></label>`:''}</div>${isData?`<fieldset class="row-metrics"><legend class="muted">Datasets · up to 8</legend>${catalogue.metrics.filter(m=>m.available).map(m=>`<label><input type="checkbox" data-row-metric="${m.id}" ${row.metrics.includes(m.id)?'checked':''}>${safe(m.name)}</label>`).join('')}</fieldset>`:''}<div class="row-legend"></div><div class="row-content"><div class="row-chart empty">Loading when visible...</div></div><p class="row-error" role="status"></p><p class="row-footnote"></p></section>`;
 }
 function destroyRuntime(rt){rt.token++;clearTimeout(rt.unloadTimer);for(const item of rt.charts)item.chart.remove();rt.charts=[];}
 async function pricePayload(row,daily=false){
  const timeframe=daily?'1d':row.interval,match=timeframe.match(/^(\d+)(s|m|h|d|w|M|y)$/),seconds=match?Number(match[1])*({s:1,m:60,h:3600,d:86400,w:604800,M:2678400,y:31622400}[match[2]]):3600;
  const limit=daily?2000:Math.max(100,Math.min(5000,row.days?Math.ceil(row.days*86400/seconds):5000));
  const body=await request('/api/candles?'+new URLSearchParams({source:row.source,symbol:row.symbol,timeframe,limit,visible_charts:'1'}),daily?300000:60000);
  const minTime=daily||!row.days?0:Date.now()/1000-row.days*86400;
  const candles=(body.candles||[]).filter(c=>Number.isFinite(c.time)&&Number.isFinite(c.close)&&c.time+seconds>minTime);
  return {metric:'price',source:row.source,symbol:row.symbol,updated:Date.now()/1000,series:[{name:row.symbol,unit:quoteUnit(row),data:candles.map(c=>({time:c.time,value:c.close}))}],candles,note:body.warning||body.diagnostics?.warning||'Provider candles · bounded to 5,000 observations'};
 }
 function quoteUnit(row){const record=instruments.get(row.source)?.find(r=>r.symbol===row.symbol);return record?.quoteAsset||row.symbol.match(/(?:[-_/])?(USDT|USDC|FDUSD|USD|EUR|BTC|ETH|BNB)$/)?.[1]||'';}
 function priceFormat(value){const v=Math.abs(value||1),precision=v>=100?2:v>=1?4:Math.min(12,Math.max(6,Math.ceil(-Math.log10(v))+4));return {type:'price',precision,minMove:10**-precision};}
 async function dailyPrice(row){if(row.source==='bybit'&&['BTCUSDT','ETHUSDT'].includes(row.symbol))try{return await seriesRequest('price',row.symbol,'1d',0);}catch{}return pricePayload(row,true);}
 function performanceUnit(id){return ['funding','basis','buyshare','btcd','ethd','btcethd','usdtd'].includes(id)?'pp':['sentiment','iv','cvd'].includes(id)?'points':'%';}
 async function loadRow(rt){
  if(rt.busy)return;rt.busy=true;const token=++rt.token,row=rt.row,generation=epoch,valid=()=>rt.token===token&&epoch===generation&&runtimes.get(row.id)===rt;
  try{
   if(row.type==='sources'){renderSources(rt);rt.loaded=true;return;}
   if(row.type==='performance'){const payload=await dailyPrice(row);if(!valid())return;const host=rt.element.querySelector('.row-content');host.innerHTML='<div class="row-performance"></div>';MarketPerformance.render(host.firstChild,MarketPerformance.calculate(payload.series[0].data));rt.element.querySelector('.row-footnote').textContent=row.symbol+' · '+row.source+' · daily closes'+(payload.stale?' · stale snapshot':'');rt.loaded=true;return;}
   const readings=[],errors=[];
   if(row.type==='price'){readings.push(['price',await pricePayload(row)]);}else{
    for(const id of row.metrics.filter(id=>metric(id)?.available)){if(!valid())return;try{readings.push([id,await seriesRequest(id,row.symbol,row.interval,row.days)]);}catch(error){errors.push(metric(id).name+': '+error.message);}}
   }
   if(!valid())return;
   rt.element.querySelector('.row-error').textContent=errors.join(' · ');drawRow(rt,readings);rt.loaded=true;
  }catch(error){if(valid()){rt.element.querySelector('.row-error').textContent=error.message+(rt.charts.length?' · previous chart retained':'');if(!rt.charts.length)rt.element.querySelector('.row-content').innerHTML='<div class="row-chart empty">No available data. Other rows remain independent.</div>';rt.loaded=true;}}
  finally{rt.busy=false;}
 }
 function drawRow(rt,readings){
  const row=rt.row,oldRange=rt.charts[0]?.chart.timeScale().getVisibleRange()||rt.savedRange,oldContext=rt.chartContext,context=JSON.stringify([row.type,row.source,row.symbol,row.interval,row.days,row.metrics]);
  const host=rt.element.querySelector('.row-content'),legend=rt.element.querySelector('.row-legend');rt.readings=readings;
  const clearPlots=()=>{for(const item of rt.charts)item.chart.remove();rt.charts=[];host.replaceChildren();host.style.minHeight='';legend.replaceChildren();};
  if(!readings.length){clearPlots();host.innerHTML='<div class="row-chart empty">Select datasets with collected history.</div>';return;}
  let groups=[];
  if(row.type==='overlay'){
   const allSeries=readings.flatMap(([id,payload])=>payload.series.filter(s=>s.data.length>1).map(s=>({...s,id}))),start=Math.max(...allSeries.map(s=>s.data[0].time)),end=Math.min(...allSeries.map(s=>s.data.at(-1).time));
   if(!allSeries.length||start>=end){clearPlots();host.innerHTML='<div class="row-chart empty">Selected datasets have no shared coverage. Try separate panels or a longer period.</div>';return;}
   // Use common coverage for comparable statistics, without deleting older observations.
   const normalized=allSeries.map(s=>{const data=s.data.filter(p=>p.time>=start&&p.time<=end),mean=data.reduce((a,p)=>a+p.value,0)/data.length,deviation=Math.sqrt(data.reduce((a,p)=>a+(p.value-mean)**2,0)/data.length);return {...s,unit:'σ',data:s.data.map(p=>({time:p.time,value:deviation?(p.value-mean)/deviation:0}))};});groups=[{series:normalized,overlay:true}];
  }else groups=readings.map(([id,payload])=>({series:payload.series.map(s=>({...s,id})),payload,id}));
  const timeline=unique(groups.flatMap(g=>g.series.flatMap(s=>s.data.map(p=>p.time)))).sort((a,b)=>a-b);let syncing=false;
  const reusable=oldContext===context&&rt.charts.length===groups.length&&groups.every((group,index)=>group.series.length===rt.charts[index].lines.length&&group.series.every((s,i)=>s.id===rt.charts[index].lines[i].id));
  if(!reusable)clearPlots();else groups.forEach((group,index)=>group.series.forEach((s,i)=>{
   const target=rt.charts[index].lines[i];target.gridKey=null;target.values=new Map(s.data.map(p=>[p.time,p.value]));target.sourceData=row.type==='price'?group.payload.candles:timeline.map(time=>target.values.has(time)?{time,value:target.values.get(time)}:{time});target.line.setData(target.sourceData);
  }));
  rt.chartContext=context;legend.replaceChildren();
  for(const [id,payload] of readings){const meta=metric(id),color=palette[Math.max(0,catalogue.metrics.filter(m=>m.available).findIndex(m=>m.id===id))%palette.length];const item=document.createElement('span');item.innerHTML=`<button data-metric-info="${id}" data-context="${row.symbol}" data-info-source="${row.source}"><i style="--series-color:${color}"></i>${safe(id==='price'?row.symbol:meta.name)} <b data-legend-reading="${id}">${number(payload.series[0].data.at(-1)?.value,payload.series[0].unit)}</b></button> <a href="${safe(id==='price'?chartUrl(row):sourceLink(id,row.symbol))}" ${id==='price'?'':'target="_blank" rel="noopener noreferrer"'}>${safe(payload.source)}${ic('arrow-up-right')}</a>`;legend.append(item);}
  const footnote=rt.element.querySelector('.row-footnote');
  footnote.textContent=(row.type==='overlay'?'Standard deviations over shared coverage, not returns · ':'')+readings.map(([id,p])=>{const data=p.series[0].data,first=data[0],last=data.at(-1);return (metric(id)?.name||id)+': '+data.length+' observations'+(first&&last?' · '+new Date(first.time*1000).toLocaleDateString()+' to '+new Date(last.time*1000).toLocaleDateString():'')+(metric(id)?.collectFromNow?' · collected since integration; older history not available here':'')+(p.stale?' · stale':'');}).join(' · ');
  if(readings.some(([id])=>id==='btcd')){const link=document.createElement('a');link.href='https://coincodex.com/bitcoin-dominance/';link.target='_blank';link.rel='noopener noreferrer';link.textContent=' · Longer BTC dominance history (CoinCodex) ↗';link.title='External provider chart; different market universe, not backfilled into this CoinGecko series';footnote.append(link);}
  const alignCoverage=()=>{if(!sharedRange)return;rangeLink=true;try{sharedRange=boundedRange(sharedRange);const times=sharedTimes();for(const item of linkedItems())try{setSharedRange(item,sharedRange,times);}catch{}}finally{rangeLink=false;}};
  if(reusable){alignCoverage();icons();return;}
  host.classList.toggle('row-panels',row.type==='panels');
  for(const group of groups){
   if(row.type==='panels'){const label=document.createElement('div');label.className='panel-label';label.textContent=metric(group.id)?.name;host.append(label);}
   const box=document.createElement('div');box.className='row-chart';box.setAttribute('role','button');box.tabIndex=0;box.setAttribute('aria-label','Expand '+row.symbol+' '+row.type+' chart');host.append(box);
   const chart=LightweightCharts.createChart(box,{autoSize:true,layout:{background:{color:'#101417'},textColor:'#a0b0b9',fontSize:11},grid:{vertLines:{color:'#263238'},horzLines:{color:'#263238'}},rightPriceScale:{minimumWidth:78},timeScale:{timeVisible:!/(d|w|M|y)$/.test(row.interval),rightOffset:2,minBarSpacing:.01,shiftVisibleRangeOnNewBar:false},crosshair:{mode:0}});
   if(window.ChartLocalTime)chart.applyOptions(ChartLocalTime.options());
   const lines=group.series.map((s,i)=>{
    const candle=row.type==='price'&&group.payload.candles,color=palette[Math.max(0,catalogue.metrics.filter(m=>m.available).findIndex(m=>m.id===s.id))%palette.length],offset=group.series.slice(0,i).filter(other=>other.id===s.id).length;
    const line=candle?chart.addSeries(LightweightCharts.CandlestickSeries,{upColor:'#2cc58c',downColor:'#f25278',priceFormat:priceFormat(group.payload.candles.at(-1)?.close),borderVisible:false,wickUpColor:'#2cc58c',wickDownColor:'#f25278'}):chart.addSeries(LightweightCharts.LineSeries,{color:palette[(palette.indexOf(color)+offset)%palette.length],priceFormat:priceFormat(s.data.at(-1)?.value),lineWidth:2,pointMarkersVisible:s.data.length===1,pointMarkersRadius:4,priceLineVisible:false,lastValueVisible:!group.overlay});
    const values=new Map(s.data.map(p=>[p.time,p.value])),sourceData=candle?group.payload.candles:timeline.map(time=>values.has(time)?{time,value:values.get(time)}:{time});line.setData(sourceData);return {line,values,id:s.id,unit:s.unit,sourceData};
   });
   const item={chart,lines,rt};rt.charts.push(item);if(rt.row.sync&&sharedRange&&linkedItems().length>1)try{setSharedRange(item,sharedRange);}catch{}else if(oldRange&&oldContext===context)chart.timeScale().setVisibleRange(oldRange);else chart.timeScale().fitContent();
   const gesture=()=>{if(!rt.row.sync||linkedItems().length<2)return;rangeLeader=item;if(!rangeLink){const times=sharedTimes(),key=times.join(',');if(!linkedItems().some(other=>other.lines.some(line=>line.gridKey!==key)))return;rangeLink=true;try{const range=boundedRange(sharedRange||item.chart.timeScale().getVisibleRange());for(const other of linkedItems())setSharedRange(other,range,times);sharedRange=range;}finally{rangeLink=false;}}};
   box.addEventListener('wheel',gesture,{passive:true,capture:true});box.addEventListener('pointerdown',gesture,true);box.addEventListener('pointermove',e=>{if(e.buttons)gesture();},true);
   chart.timeScale().subscribeVisibleLogicalRangeChange(range=>shareRange(item,range));
   chart.subscribeCrosshairMove(event=>{if(syncing)return;syncing=true;for(const other of rt.charts){if(other===item)continue;const first=other.lines[0],value=first?.values.get(event.time);if(value!==undefined)other.chart.setCrosshairPosition(value,event.time,first.line);else other.chart.clearCrosshairPosition();}for(const [id,payload] of rt.readings){const p=event.time?payload.series[0].data.find(p=>p.time===event.time):payload.series[0].data.at(-1);const label=legend.querySelector(`[data-legend-reading="${id}"]`);if(label)label.textContent=number(p?.value,payload.series[0].unit);}syncing=false;});
   let start,dragged=false;box.onpointerdown=e=>{start=[e.clientX,e.clientY];dragged=false;};box.onpointermove=e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>6)dragged=true;};box.onclick=()=>{if(!dragged&&!expanded)openExpanded(rt);start=null;};box.onkeydown=e=>{if(['Enter',' '].includes(e.key)&&!expanded){e.preventDefault();openExpanded(rt);}};box.ondblclick=()=>{if(expanded?.rt===rt&&performance.now()-expanded.at>400)closeExpanded();};
  }
  alignCoverage();
  icons();
 }
 function renderSources(rt){rt.element.querySelector('.row-content').innerHTML='<div class="row-source-list">'+catalogue.sources.slice(0,9).map(source=>`<article class="source-item"><h3>${safe(source.name)}</h3><small>${safe({free:'Free API',paid:'Paid API',unknown:'Access not verified',library:'Charting library',opensource:'Open-source tooling'}[source.access])}</small><p>${safe(source.note)}</p><div class="commands"><a href="${safe(source.chartUrl)}" target="_blank" rel="noopener noreferrer">Open Chart${ic('external-link')}</a>${source.docsUrl?`<a href="${safe(source.docsUrl)}" target="_blank" rel="noopener noreferrer">API Docs${ic('external-link')}</a>`:''}</div></article>`).join('')+'</div>';
  rt.element.querySelector('.row-footnote').innerHTML='<a href="/community/market-data">Browse all '+catalogue.sources.length+' data sources</a>';icons();}
 function renderSidebarModules(){const w=current();document.querySelector('.workspace-body').classList.remove('no-sidebar');$('workspace-sidebar').hidden=false;
  $('workspace-sidebar').innerHTML=w.sidebar.map((id,i)=>`<section class="sidebar-module" data-module="${id}"><h2>${{movers:'Crypto movers',watchlist:'Watchlist',alerts:'Alerts',indices:'Market indices',research:'Research Workspaces',performance:'Performance'}[id]}${editing?`<button data-side-up="${i}" aria-label="Move sidebar module up">${ic('arrow-up')}</button>`:''}</h2>${id==='alerts'?'<div id="workspace-alerts" class="alert-sidebar"></div>':id==='indices'?indexLinks():id==='movers'?'<div id="workspace-movers"></div>':id==='watchlist'?'<div id="workspace-watchlist"></div>':id==='performance'?`<span class="muted">${w.metricSymbol} · Bybit</span><div id="sidebar-performance"></div><p class="sidebar-performance-note"></p>`:'<a class="research-link" href="/community/market-data#metrics=price,oi,funding&view=overlay">Price &amp; leverage '+ic('arrow-up-right')+'</a><a class="research-link" href="/community/market-data#metrics=price,stablecoins,sentiment&view=overlay">Liquidity &amp; sentiment '+ic('arrow-up-right')+'</a><a class="research-link" href="/community/market-data#metrics=price,iv,sentiment&view=overlay">Volatility context '+ic('arrow-up-right')+'</a>'}</section>`).join('');renderWatchlist();if(w.sidebar.includes('movers'))MarketMovers.render($('workspace-movers'));if(w.sidebar.includes('performance'))loadSidebarPerformance(w,epoch);
  if(w.sidebar.includes('alerts'))window.ChartWorkspace.mountAlerts($('workspace-alerts'),()=>{const row=current().rows.find(row=>row.type==='price')||current().rows[0]||defaultRow('price'),node=document.createElement('div');node.innerHTML='<span class="selected-symbol"></span>';node.firstChild.textContent=row.symbol;return {node,sourceSelect:{value:row.source},symbolSelect:{value:row.symbol},timeframeSelect:{value:row.interval}};});icons();}
 function renderSidebar(){
  const ticker=$('ticker-viewport');ticker?.remove();renderSidebarModules();
  const section=document.createElement('section');section.className='sidebar-module pinned-prices';section.innerHTML='<h2>Pinned prices<button type="button" class="add-pinned-price" title="Add pinned price" aria-label="Add pinned price">'+ic('plus')+'</button></h2>';
  if(ticker)section.append(ticker);$('workspace-sidebar').prepend(section);renderTicker();
  section.querySelector('.add-pinned-price').onclick=()=>{editing=true;rebuild();requestAnimationFrame(()=>{$('pin-add-symbol').scrollIntoView({block:'center',behavior:'smooth'});$('pin-add-symbol').focus();});};
 }
 let watchSort={key:'symbol',descending:false};
 function renderWatchlist(){
  const host=$('workspace-watchlist');if(!host)return;const map=new Map((quoteSnapshot?.quotes||[]).map(q=>[q.symbol,q]));
  const rows=current().headerSymbols.map(symbol=>{const settings=pinSettings(current(),symbol),quote=pinQuotes.get(settings.source+':'+symbol)||(settings.source==='bybit'?map.get(symbol):null);return {...quote,symbol,source:settings.source,change1h:quote?.changes?.['1h'],change4h:quote?.changes?.['4h'],change24h:quote?.changes?.['24h']??quote?.change24h,change7d:quote?.changes?.['7d']};}).sort((a,b)=>{const x=a[watchSort.key],y=b[watchSort.key];return (watchSort.descending?-1:1)*(typeof x==='string'?x.localeCompare(y):((x??-Infinity)-(y??-Infinity)||0));});
  host.innerHTML=`<table><thead><tr>${[['symbol','Symbol'],['last','Last'],['change1h','1h'],['change4h','4h'],['change24h','1d'],['change7d','1w']].map(([key,label])=>`<th aria-sort="${watchSort.key===key?(watchSort.descending?'descending':'ascending'):'none'}"><button data-watch-sort="${key}">${label}${watchSort.key===key?ic(watchSort.descending?'chevron-down':'chevron-up'):''}</button></th>`).join('')}</tr></thead><tbody>${rows.map(q=>`<tr title="${safe(q.source)}"><td><a href="${chartUrl(q)}">${safe(q.symbol.replace('USDT',''))}</a></td><td>${number(q.last)}</td>${['change1h','change4h','change24h','change7d'].map(key=>`<td class="${q[key]>0?'positive':q[key]<0?'negative':''}">${percent(q[key])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;icons();
 }
 async function loadSidebarPerformance(w,generation){const host=$('sidebar-performance');MarketPerformance.render(host,MarketPerformance.calculate([]));try{const payload=await dailyPrice({source:'bybit',symbol:w.metricSymbol});if(generation!==epoch||!host.isConnected)return;MarketPerformance.render(host,MarketPerformance.calculate(payload.series[0].data));host.nextElementSibling.textContent='Daily close change'+(payload.stale?' · stale snapshot':'');}catch{if(host.isConnected)host.nextElementSibling.textContent='Daily history unavailable';}}
 function openExpanded(rt){if(rt.row.type==='price')openNativeChart(chartUrl(rt.row),rt);else openDatasetChart(rt);}
 function decorateDatasetChart(rt){
  if(expanded?.kind!=='dataset'||expanded.rt!==rt)return;
  const heading=rt.element.querySelector('.row-heading h2'),commands=rt.element.querySelector('.row-heading .commands');
  if(!commands.querySelector('.dataset-modal-actions')){
    expanded.headingHTML=heading.innerHTML;
    const actions=document.createElement('span');actions.className='dataset-modal-actions';
    const explorer=document.createElement('a');explorer.className='dataset-explorer-link';explorer.textContent='Open Data Explorer';
    const back=document.createElement('button');back.type='button';back.dataset.datasetBack='';back.textContent='Back to Dashboard';back.onclick=()=>closeExpanded();actions.append(explorer,back);commands.append(actions);
  }
  const ids=rt.row.metrics||[],names=ids.map(id=>metric(id)?.name||id);
  heading.textContent=names.length&&names.length<=3?names.join(' / '):'Dataset comparison';
  commands.querySelector('.dataset-explorer-link').href=explorerUrl(rt.row);
 }
 function openDatasetChart(rt){
  if(expanded)return;closeInfo();const slot=document.createElement('div');slot.className='dataset-row-placeholder';slot.style.height=rt.element.getBoundingClientRect().height+'px';rt.element.before(slot);
  expanded={kind:'dataset',rt,slot,focus:document.activeElement,at:performance.now()};
  $('row-dialog').classList.add('dataset-chart-modal');$('expanded-row-content').replaceChildren(rt.element);decorateDatasetChart(rt);$('row-dialog').showModal();history.pushState({dashboard3Chart:true},'','#chart');
  requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)$('row-dialog').animate([{opacity:0,transform:'translateY(10px) scale(.985)'},{opacity:1,transform:'none'}],{duration:380,easing:'cubic-bezier(.16,1,.3,1)'});
  rt.element.querySelector('[data-dataset-back]').focus();
 }
 function openNativeChart(href,rt=null){
  if(expanded)return;closeInfo();const url=new URL(href,location.origin);if(url.origin!==location.origin||url.pathname!=='/charts')return;
  url.searchParams.set('layout','1');url.searchParams.set('embedded','1');url.searchParams.set('dashboardModal','3');url.searchParams.delete('fullscreen');
  const frame=document.createElement('iframe');frame.className='native-chart-frame';frame.title='Full chart with indicators';frame.src=url.pathname+url.search;
  expanded={rt,frame,focus:document.activeElement,at:performance.now()};$('expanded-row-content').replaceChildren(frame);
  $('row-dialog-close').classList.add('chart-return-close');$('row-dialog-close').parentElement.classList.add('chart-return-hotspot');icons();
  $('row-dialog').classList.remove('is-maximized');$('row-dialog-maximize').setAttribute('aria-pressed','false');$('row-dialog-maximize').setAttribute('aria-label','Maximize chart');$('row-dialog-maximize').title='Maximize chart';$('row-dialog-maximize').innerHTML=ic('maximize');icons();
  $('row-dialog').showModal();history.pushState({dashboard3Chart:true},'','#chart');
  frame.onload=()=>{try{frame.contentDocument.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&!frame.contentDocument.querySelector('dialog[open]')){e.preventDefault();closeExpanded();}});frame.contentDocument.addEventListener('click',e=>{if(e.target.closest('.chart-fullscreen-button')){e.preventDefault();e.stopImmediatePropagation();openStandaloneChart();}},true);}catch{}};
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)$('row-dialog').animate([{opacity:0,transform:'translateY(10px) scale(.985)'},{opacity:1,transform:'none'}],{duration:380,easing:'cubic-bezier(.16,1,.3,1)'});
  frame.focus();
 }
 function openStandaloneChart(){
  if(!expanded?.frame||expanded.closing)return;
  const url=new URL(expanded.frame.src,location.origin);
  try{const doc=expanded.frame.contentDocument;for(const [key,id]of [['source','global-source-select'],['symbol','global-symbol-select'],['timeframe','global-timeframe-select']]){const value=doc.getElementById(id)?.value;if(value)url.searchParams.set(key,value);}}catch{}
  url.searchParams.delete('embedded');url.searchParams.delete('dashboardModal');url.searchParams.delete('fullscreen');url.searchParams.set('layout','1');
  location.replace(url.pathname+url.search);
 }
 function closeExpanded(animate=true){if(!expanded)return;const old=expanded;if(old.closing)return;old.closing=true;
  const restore=()=>{if(expanded!==old)return;expanded=null;if(old.kind==='dataset'){const row=old.rt.element;row.querySelector('.dataset-modal-actions')?.remove();row.querySelector('.row-heading h2').innerHTML=old.headingHTML;old.slot.replaceWith(row);$('row-dialog').classList.remove('dataset-chart-modal');requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));}else old.frame.src='about:blank';$('expanded-row-content').replaceChildren();$('row-dialog').close();old.focus?.focus();if(animate&&history.state?.dashboard3Chart)history.back();};
  if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)$('row-dialog').animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(8px) scale(.99)'}],{duration:200,easing:'ease-in'}).finished.then(restore,restore);else restore();
 }
 function closeInfo(){clearTimeout(hoverTimer);clearTimeout(hideTimer);infoToken++;$('workspace-info').hidden=true;}
 async function showInfo(trigger){
  clearTimeout(hideTimer);const token=++infoToken,symbol=trigger.dataset.symbolInfo||trigger.dataset.context||current().metricSymbol,id=trigger.dataset.symbolInfo?'price':trigger.dataset.metricInfo,meta=metric(id),source=trigger.dataset.infoSource||'bybit',host=$('workspace-info');if(!meta)return;
  const container=$('row-dialog').open?$('row-dialog'):document.body;if(host.parentNode!==container)container.append(host);
  const quote=source==='bybit'?quoteSnapshot?.quotes.find(q=>q.symbol===symbol):null,g=meta.guide,price=id==='price',rowId=trigger.closest('[data-row-id]')?.dataset.rowId,snapshot=runtimes.get(rowId)?.readings?.find(([key])=>key===id)?.[1]||(source==='bybit'?metricSnapshots.get(symbol+':'+id):null);
  host.innerHTML=`<div class="info-heading"><h2>${safe(price?symbol:meta.name)}</h2><button data-info-close aria-label="Close dataset details">${ic('x')}</button></div><p>${safe(g.description)}</p>${price&&quote?`<dl><dt>Last</dt><dd>${number(quote.last,'USDT')}</dd><dt>24-hour change</dt><dd>${number(quote.change24h,'%')}</dd><dt>24-hour high / low</dt><dd>${number(quote.high24h)} / ${number(quote.low24h)}</dd><dt>24-hour turnover</dt><dd>${number(quote.turnover24h,'USDT')}</dd><dt>Funding per event</dt><dd>${number(quote.fundingRate,'%')}</dd></dl>`:''}<h3>Constructive context</h3><p>${safe(g.constructive)}</p><h3>Risk context</h3><p>${safe(g.risk)}</p><h3>Limits &amp; interpretation</h3><p>${safe(price&&source!=='bybit'?'Price candles from '+source+'. The Bybit guide above applies to the default feed only.':g.caveat)}</p><div class="info-actions"><a href="${price?chartUrl({source,symbol,interval:'1h'}):sourceLink(id,symbol)}" ${price?'':'target="_blank" rel="noopener noreferrer"'}>${safe(price?'Charts':meta.sourceName)}${ic('arrow-up-right')}</a><a href="/community/market-data#metrics=${id}&symbol=${encodeURIComponent(symbol)}">Data Explorer${ic('arrow-up-right')}</a></div><p class="performance-note">${snapshot?'Snapshot '+new Date(snapshot.updated*1000).toLocaleString()+(snapshot.stale?' · stale':''):price&&quoteSnapshot?'Quote snapshot '+new Date(quoteSnapshot.updated*1000).toLocaleString()+(quoteSnapshot.stale?' · stale':''):safe(meta.unit)}</p><h3>Performance</h3><div class="info-performance"></div><p class="performance-note" data-performance-status>Loading daily history...</p>`;
  const performance=host.querySelector('.info-performance');host.querySelector('.info-heading').after(performance.previousElementSibling,performance,host.querySelector('[data-performance-status]'));const quoteDetails=host.querySelector('dl');if(quoteDetails)host.querySelector('.info-heading').after(quoteDetails);
  if(snapshot){const details=document.createElement('dl'),series=snapshot.series[0],last=series.data.at(-1);details.innerHTML=`<dt>Latest observation</dt><dd>${number(last?.value,series.unit)}</dd><dt>Observation time</dt><dd>${last?new Date(last.time*1000).toLocaleString():'Unavailable'}</dd><dt>Available observations</dt><dd>${series.data.length}</dd><dt>Source</dt><dd>${safe(snapshot.source)}</dd>`;host.querySelector('.info-heading').after(details);}
  if(price&&!quote&&!snapshot){const settings=pinSettings(current(),symbol),pin=pinQuotes.get(source+':'+symbol+':'+settings.period);if(pin){const details=document.createElement('dl');details.innerHTML=`<dt>Last</dt><dd>${number(pin.last)}</dd><dt>${settings.period} change</dt><dd>${number(pin.change,'%')}</dd><dt>Source</dt><dd>${safe(source)}</dd>`;host.querySelector('.info-heading').after(details);}}
  host.hidden=false;icons();MarketPerformance.render(host.querySelector('.info-performance'),MarketPerformance.calculate([],performanceUnit(id)));positionInfo(trigger);
  if(!meta.available){host.querySelector('[data-performance-status]').textContent=meta.reason+'. This tile links to the provider; no values or performance are estimated.';return;}
  try{const payload=price?await dailyPrice({source,symbol}):await seriesRequest(id,symbol,'1d',0);if(token!==infoToken||host.hidden)return;
   MarketPerformance.render(host.querySelector('.info-performance'),MarketPerformance.calculate(payload.series[0].data,performanceUnit(id)));host.querySelector('[data-performance-status]').textContent=(performanceUnit(id)==='pp'?'Change in percentage points':performanceUnit(id)==='%'?'Percentage change':'Change in points / units')+' · available daily observations'+(payload.stale?' · stale snapshot':'');positionInfo(trigger);
  }catch{if(token===infoToken)host.querySelector('[data-performance-status]').textContent='Daily history unavailable; no values estimated.';}
 }
 function positionInfo(trigger){if(!trigger.isConnected)return;const host=$('workspace-info'),rect=trigger.getBoundingClientRect();host.style.left=Math.max(8,Math.min(rect.left,innerWidth-host.offsetWidth-8))+'px';host.style.top=Math.max(8,Math.min(rect.bottom+7,innerHeight-host.offsetHeight-8))+'px';}
 const instruments=new Map();
 function indexLinks(){return '<div class="index-links">'+[['ETH / BTC','/charts?source=binance&symbol=ETHBTC&timeframe=1d'],['BTC dominance','CRYPTOCAP:BTC.D'],['ETH dominance','CRYPTOCAP:ETH.D'],['BTC + ETH dominance','CRYPTOCAP:BTC.D+CRYPTOCAP:ETH.D'],['USDT dominance','CRYPTOCAP:USDT.D'],['Total market cap','CRYPTOCAP:TOTAL'],['Market cap ex BTC','CRYPTOCAP:TOTAL2'],['Market cap ex BTC + ETH','CRYPTOCAP:TOTAL3'],['Others market cap','CRYPTOCAP:OTHERS']].map(([name,target])=>{const internal=target.startsWith('/');return `<a class="research-link" href="${internal?target:'https://www.tradingview.com/chart/?symbol='+encodeURIComponent(target)}" ${internal?'':'target="_blank" rel="noopener noreferrer"'}>${safe(name)}${ic('arrow-up-right')}</a>`;}).join('')+'</div>';}
 async function pinSymbolChoices(){const source=$('pin-add-source').value,q=$('pin-add-symbol').value.toUpperCase();
  const rows=await exchangeInstruments(source);if(source!==$('pin-add-source').value)return;
  $('pin-symbol-options').replaceChildren(...rows.filter(row=>(row.symbol+' '+row.description+' '+row.displaySymbol).toUpperCase().includes(q)).slice(0,150).map(row=>new Option((row.type||'')+' · '+row.description,String(row.displaySymbol||row.symbol).toUpperCase())));
  if(!rows.length)$('pin-add-status').textContent='Symbol catalogue unavailable for this exchange.';
 }
 async function addPinnedPrice(){const source=$('pin-add-source').value,typed=$('pin-add-symbol').value.trim().toUpperCase(),period=$('pin-add-period').value;
  $('pin-add-status').textContent='Checking symbol...';await pinSymbolChoices();
  const choices=await exchangeInstruments(source),record=choices.find(row=>(row.displaySymbol||row.symbol).toUpperCase()===typed)||choices.find(row=>row.symbol.toUpperCase()===typed);if(!record){$('pin-add-status').textContent='Choose a valid symbol from this exchange.';return;}
  const w=current();if(w.headerSymbols.length>=36&&!w.headerSymbols.includes(record.symbol)){$('pin-add-status').textContent='Up to 36 pinned prices.';return;}w.headerSymbols=unique([...w.headerSymbols,record.symbol]);w.pinOptions[record.symbol]={source:record.source,period};changed();rebuild();$('pin-add-symbol').value='';$('pin-symbol-options').replaceChildren();$('pin-add-status').textContent=record.symbol+' added · '+record.source+' · '+period+' change';
 }
 async function search(){const q=$('workspace-search').value.trim().toLowerCase(),seq=++searchSeq,generation=epoch,scope=$('search-scope').value,exchange=$('search-exchange').value,host=$('workspace-results');if(!q){host.hidden=true;return;}host.hidden=false;host.innerHTML='<p class="muted">Searching...</p>';let symbols=[];
  if(['all','symbols'].includes(scope))symbols=(await exchangeInstruments(exchange)).filter(r=>(r.symbol+' '+r.description+' '+r.exchange+' '+r.type+' '+r.displaySymbol).toLowerCase().includes(q)||r.symbol.replace(/[^a-z0-9]/gi,'').toLowerCase().includes(q.replace(/[^a-z0-9]/g,''))||((r.quoteAsset||'')+(r.baseAsset||'')).toLowerCase()===q.replace(/[^a-z0-9]/g,'')).slice(0,30).map(r=>({...r,description:(r.description||r.symbol)+' · '+(r.type||config.sources[r.source]?.marketType||'')}));
  if(seq!==searchSeq||epoch!==generation)return;const metrics=['all','metrics'].includes(scope)?catalogue.metrics.filter(m=>(m.name+' '+m.sourceName+' '+(m.aliases||[]).join(' ')).toLowerCase().includes(q)):[],sources=['all','sources'].includes(scope)?catalogue.sources.filter(s=>(s.name+' '+s.group+' '+s.capabilities.join(' ')).toLowerCase().includes(q)).slice(0,15):[];
  host.innerHTML=(symbols.length?'<h3>Symbols</h3>'+symbols.map(s=>`<div class="search-result"><div>${safe(s.displaySymbol||s.symbol)}<small>${safe(s.description)} · ${safe(s.source)}</small></div><div class="commands"><a href="${chartUrl({symbol:s.symbol,source:s.source})}">Charts${ic('arrow-up-right')}</a><button data-search-row="${safe(s.symbol)}" data-source="${safe(s.source)}" title="Add symbol chart">${ic('plus')}Chart</button><button data-search-pin="${safe(s.symbol)}" data-source="${safe(s.source)}" title="Pin to header">${ic('pin')}</button></div></div>`).join(''):'')+(metrics.length?'<h3>Datasets</h3>'+metrics.map(m=>`<div class="search-result"><div>${safe(m.name)}<small>${safe(m.sourceName)} · ${safe(m.collectFromNow?'Daily history collecting from today':m.available?'Available integration':m.reason)}</small></div><div class="commands"><button data-search-dataset="${m.id}" ${m.available?'':'disabled'} title="Add dataset chart">${ic('plus')}Chart</button><button data-search-metric="${m.id}" ${m.available?'':'disabled'} title="Pin market metric">${ic('pin')}</button><a href="${safe(m.chartUrl)}" target="_blank" rel="noopener noreferrer">Open Chart${ic('arrow-up-right')}</a></div></div>`).join(''):'')+(sources.length?'<h3>Data sources</h3>'+sources.map(s=>`<div class="search-result"><div>${safe(s.name)}<small>${safe(s.access)} API · ${safe(s.capabilities.join(', '))}</small></div><div class="commands"><a href="${safe(s.chartUrl)}" target="_blank" rel="noopener noreferrer">Open Chart${ic('external-link')}</a>${s.docsUrl?`<a href="${safe(s.docsUrl)}" target="_blank" rel="noopener noreferrer">API Docs${ic('external-link')}</a>`:''}</div></div>`).join(''):'');if(!host.innerHTML)host.textContent='No matching symbols, datasets or sources.';icons();
 }
 function addRow(row){if(current().rows.length>=24)return;$('workspace-results').hidden=true;current().rows.push(row);changed();rebuild();requestAnimationFrame(()=>runtimes.get(row.id)?.element.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'}));}
 function updateRow(row,rt){closeInfo();destroyRuntime(rt);rt.loaded=false;rt.busy=false;rt.savedRange=null;const old=rt.element,newElement=document.createElement('div');newElement.innerHTML=rowHTML(row);rt.element=newElement.firstChild;old.replaceWith(rt.element);observer.unobserve(old);observer.observe(rt.element);if(rt.visible||expanded?.rt===rt)loadRow(rt);compactRows();decorateDatasetChart(rt);icons();changed();}
 function bind(){
  const exit=document.createElement('div');exit.className='customize-exit';exit.innerHTML=`<button type="button" aria-label="Close Customize" title="Back to dashboard (Escape)">${ic('x')}</button>`;document.body.append(exit);
  const finishEditing=()=>{if(!editing)return;editing=false;rebuild();$('workspace-search').focus({preventScroll:true});};
  exit.querySelector('button').onclick=finishEditing;
  window.addEventListener('message',event=>{if(!expanded?.frame||event.origin!==location.origin||event.source!==expanded.frame.contentWindow||event.data?.type!=='zgua-dashboard-chart-action')return;if(event.data.action==='open')openStandaloneChart();else if(event.data.action==='back')closeExpanded();});
  document.addEventListener('click',event=>{const link=event.target.closest('[data-dataset-row]');if(link&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey){const rt=runtimes.get(link.dataset.datasetRow);if(rt){event.preventDefault();openDatasetChart(rt);}}});
  document.addEventListener('click',e=>{const link=e.target.closest('a[href]');if(link&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&link.target!=='_blank'){const url=new URL(link.href,location.href);if(url.origin===location.origin&&url.pathname==='/charts'){e.preventDefault();e.stopPropagation();openNativeChart(url.href);}}},true);
  window.addEventListener('popstate',()=>{if(expanded)closeExpanded(false);});
  $('workspace-edit').onclick=()=>{editing=!editing;menu(false);rebuild();if(editing)$('workspace-editor').scrollIntoView({block:'start'});};$('workspace-refresh').onclick=()=>{menu(false);cache.clear();refreshHeader();for(const rt of runtimes.values())if(rt.visible||expanded?.rt===rt)loadRow(rt);if(current().sidebar.includes('performance'))loadSidebarPerformance(current(),epoch);};
  $('workspace-select').onchange=e=>{model.active=e.target.value;quoteSnapshot=null;changed();rebuild();};$('workspace-name').onchange=e=>{current().name=e.target.value.trim().slice(0,48)||'Workspace';changed();rebuild();};
  $('workspace-columns').onchange=e=>{current().columns=Number(e.target.value);changed();document.documentElement.style.setProperty('--row-columns',current().columns);};$('workspace-header-rows').onchange=e=>{current().headerRows=Number(e.target.value);changed();renderTicker();};
  $('metric-context').onchange=e=>{current().metricSymbol=e.target.value;changed();rebuild();};
  $('workspace-copy').onclick=()=>{if(model.items.length>=8){$('workspace-save-state').textContent='Up to 8 saved workspaces.';return;}const item=JSON.parse(JSON.stringify(current()));item.id=uid();item.name=item.name.slice(0,40)+' copy';item.rows.forEach(r=>r.id=uid());model.items.push(item);model.active=item.id;changed();rebuild();};
  $('workspace-delete').onclick=()=>{if(model.items.length===1){$('workspace-save-state').textContent='Keep at least one workspace.';return;}if(!confirm('Delete this saved workspace?'))return;model.items=model.items.filter(w=>w.id!==model.active);model.active=model.items[0].id;changed();rebuild();};
  $('workspace-reset').onclick=()=>{if(!confirm('Reset this workspace layout?'))return;const old=current(),next=defaultWorkspace(old.name);next.id=old.id;model.items[model.items.indexOf(old)]=next;changed();rebuild();};
  $('workspace-add-row').onclick=()=>addRow(defaultRow('price'));
  $('workspace-search').oninput=e=>{e.target.value=e.target.value.toUpperCase();searchSeq++;clearTimeout(searchTimer);searchTimer=setTimeout(search,250);};$('workspace-search').onfocus=()=>{if($('workspace-search').value)search();};$('search-scope').onchange=search;$('search-exchange').onchange=search;
  let pinTimer;$('pin-add-symbol').oninput=e=>{e.target.value=e.target.value.toUpperCase();clearTimeout(pinTimer);pinTimer=setTimeout(pinSymbolChoices,300);};$('pin-add-source').onchange=()=>{$('pin-add-symbol').value='';$('pin-add-status').textContent='';pinSymbolChoices();};$('pin-add-price').onclick=addPinnedPrice;
  document.addEventListener('change',e=>{
   const t=e.target;if(t.dataset.metricPin){const w=current();w.metricIds=t.checked?unique([...w.metricIds,t.dataset.metricPin]).slice(0,24):w.metricIds.filter(id=>id!==t.dataset.metricPin);changed();rebuild();return;}
   if(t.hasAttribute('data-pin-period')||t.hasAttribute('data-pin-exchange')){const w=current(),symbol=w.headerSymbols[Number(t.dataset.pinPeriod??t.dataset.pinExchange)];w.pinOptions[symbol]={...pinSettings(w,symbol),[t.hasAttribute('data-pin-period')?'period':'source']:t.value};changed();renderTicker();refreshHeader();return;}
   if(t.dataset.sidebarPin){const w=current();w.sidebar=t.checked?unique([...w.sidebar,t.dataset.sidebarPin]):w.sidebar.filter(id=>id!==t.dataset.sidebarPin);changed();renderSidebar();return;}
   const el=t.closest('[data-row-id]'),rt=el&&runtimes.get(el.dataset.rowId);if(!rt)return;const row=rt.row;
   if(t.hasAttribute('data-row-sync')){row.sync=t.checked;rangeLeader=null;cancelAnimationFrame(rangeFrame);rangeFrame=0;rangeLink=true;try{if(!row.sync)for(const item of rt.charts){const range=item.chart.timeScale().getVisibleRange();for(const line of item.lines){line.line.setData(line.sourceData);line.gridKey=null;}if(range)item.chart.timeScale().setVisibleRange(range);}const items=linkedItems();if(items.length<2)sharedRange=null;else{sharedRange=boundedRange(sharedRange||items[0].chart.timeScale().getVisibleRange());const times=sharedTimes();for(const item of items)setSharedRange(item,sharedRange,times);}}finally{rangeLink=false;}changed();return;}
   if(t.dataset.rowField){const field=t.dataset.rowField;row[field]=['days','height'].includes(field)?Number(t.value):t.value;if(field==='height'){rt.element.style.setProperty('--chart-height',row.height+'px');changed();return;}
    if(['overlay','panels'].includes(row.type)){row.source='bybit';if(!['BTCUSDT','ETHUSDT'].includes(row.symbol))row.symbol='BTCUSDT';if(!['1h','4h','1d'].includes(row.interval))row.interval='4h';}else if(field==='source'){const info=config.sources[row.source];row.symbol=info?.symbols?.[0]||row.symbol;if(!info?.timeframes?.includes(row.interval))row.interval=info?.timeframes?.[0]||'1h';}
    updateRow(row,rt);
   }else if(t.dataset.rowMetric){if(t.checked&&row.metrics.length>=8){t.checked=false;rt.element.querySelector('.row-error').textContent='Select up to 8 datasets per row.';return;}row.metrics=t.checked?[...row.metrics,t.dataset.rowMetric]:row.metrics.filter(id=>id!==t.dataset.rowMetric);updateRow(row,rt);}
  });
  document.addEventListener('click',e=>{
   const t=e.target.closest('button');if(!t)return;
   if(t.hasAttribute('data-pin-remove')){current().headerSymbols.splice(Number(t.dataset.pinRemove),1);changed();rebuild();}
   if(t.hasAttribute('data-pin-left')){const a=current().headerSymbols,i=Number(t.dataset.pinLeft);if(i>0)[a[i-1],a[i]]=[a[i],a[i-1]];changed();rebuild();}
   if(t.hasAttribute('data-side-up')){const a=current().sidebar,i=Number(t.dataset.sideUp);if(i>0)[a[i-1],a[i]]=[a[i],a[i-1]];changed();renderSidebar();}
   if(t.dataset.pinSort){const key=t.dataset.pinSort;pinSort={key,descending:pinSort?.key===key?!pinSort.descending:false};renderTicker();}
   if(t.dataset.watchSort){const key=t.dataset.watchSort;watchSort={key,descending:watchSort.key===key?!watchSort.descending:false};renderWatchlist();}
   if(t.dataset.searchPin){if(current().headerSymbols.length<36)current().headerSymbols=unique([...current().headerSymbols,t.dataset.searchPin]);current().pinOptions[t.dataset.searchPin]={source:t.dataset.source||'bybit',period:'24h'};changed();rebuild();}
   if(t.dataset.searchMetric){const id=t.dataset.searchMetric;if(id==='price'){addRow(defaultRow('price'));return;}current().metricIds=unique([...current().metricIds,id]).slice(0,24);changed();rebuild();}
   if(t.dataset.searchRow){const row=defaultRow('price');row.symbol=t.dataset.searchRow;row.source=t.dataset.source;addRow(row);}
   if(t.dataset.searchDataset){const row=defaultRow('panels');row.metrics=[t.dataset.searchDataset];addRow(row);}
   if(t.dataset.rowAction){const rt=runtimes.get(t.dataset.id);if(!rt)return;const a=t.dataset.rowAction,rows=current().rows,index=rows.indexOf(rt.row);if(a==='expand'){openExpanded(rt);return;}if(a==='delete')rows.splice(index,1);if(a==='up'&&index>0)[rows[index-1],rows[index]]=[rows[index],rows[index-1]];if(a==='duplicate'&&rows.length<24){const copy=JSON.parse(JSON.stringify(rt.row));copy.id=uid();rows.splice(index+1,0,copy);}changed();rebuild();}
   if(t.dataset.metricInfo&&t.closest('#workspace-metrics')){location.assign('/community/market-data#metrics='+encodeURIComponent(t.dataset.metricInfo)+'&symbol='+encodeURIComponent(t.dataset.context||current().metricSymbol));return;}
   if(t.dataset.metricInfo||t.dataset.symbolInfo){clearTimeout(hoverTimer);showInfo(t);}if(t.hasAttribute('data-info-close'))closeInfo();
  });
  document.addEventListener('pointerover',e=>{const t=e.target.closest('[data-metric-info],[data-symbol-info]');if(t&&!t.contains(e.relatedTarget)){clearTimeout(hideTimer);clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>showInfo(t),550);}});
  document.addEventListener('pointerout',e=>{const t=e.target.closest('[data-metric-info],[data-symbol-info]');if(t&&!t.contains(e.relatedTarget)){clearTimeout(hoverTimer);hideTimer=setTimeout(closeInfo,240);}});
  $('workspace-info').onpointerenter=()=>clearTimeout(hideTimer);$('workspace-info').onpointerleave=()=>{hideTimer=setTimeout(closeInfo,240);};
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('#logo-menu'))menu(false);if(!e.target.closest('.universal-search')){$('workspace-results').hidden=true;searchSeq++;}if(!e.target.closest('#workspace-info,[data-metric-info],[data-symbol-info]'))closeInfo();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(editing&&!document.querySelector('dialog[open]'))finishEditing();closeInfo();menu(false);$('workspace-results').hidden=true;searchSeq++;}});
  $('row-dialog-close').onclick=()=>closeExpanded();$('row-dialog-bottom').onclick=()=>closeExpanded();$('row-dialog').addEventListener('cancel',e=>{e.preventDefault();closeExpanded();});
  $('row-dialog-maximize').onclick=openStandaloneChart;
  const outsideChart=e=>{const r=$('row-dialog').getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;};
  let chartBackdropDown=false;
  $('row-dialog').addEventListener('pointerdown',e=>{chartBackdropDown=e.target===$('row-dialog')&&outsideChart(e);});
  $('row-dialog').addEventListener('click',e=>{if(chartBackdropDown&&e.target===$('row-dialog')&&outsideChart(e))closeExpanded();chartBackdropDown=false;});
  document.querySelector('.workspace-header').append($('workspace-metrics'));
  window.addEventListener('resize',closeInfo);window.addEventListener('scroll',closeInfo,{passive:true});
  window.addEventListener('pagehide',()=>{if(!model)return;clearTimeout(saveTimer);localSave();closeExpanded(false);observer?.disconnect();for(const rt of runtimes.values())destroyRuntime(rt);});
  window.addEventListener('pageshow',event=>{if(event.persisted&&model)rebuild();});
 }
 function tick(now){if(now-tickerLast>25){const elapsed=Math.min(80,now-tickerLast);tickerLast=now;const host=$('ticker-viewport');if(!document.hidden&&!tickerPaused&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&host.scrollWidth>host.clientWidth+2){host.scrollLeft+=scrollDirection*elapsed*.022;if(host.scrollLeft>=host.scrollWidth-host.clientWidth-1)scrollDirection=-1;if(host.scrollLeft<=0)scrollDirection=1;}}requestAnimationFrame(tick);}
 async function init(){
  window.ChartAlertContext={csrfToken:()=>account?.csrf||''};
  MarketMovers.configure({request,icons,getSources:()=>config.sources||{},getInstruments:exchangeInstruments});
  catalogue=await request('/api/market-data/catalog');try{config=await request('/api/config',300000);}catch{}
  try{account=await request('/api/account/session');window.ZguaNavigation?.setUser(account.user);}catch{}let raw,recovered=false,canRecover=false;try{raw=JSON.parse((account?.user?account.profile?.[KEY]:localStorage.getItem(KEY))||'null');if(account?.user&&localStorage.getItem(storageKey()+':pending')){const draft=JSON.parse(localStorage.getItem(storageKey())||'null'),pendingDraft=JSON.parse(localStorage.getItem(storageKey()+':pending'));if(draft){raw=draft;recovered=true;canRecover=(account.profile?.[KEY]??null)===pendingDraft.base;}}}catch{}model=normalize(raw);
  for(const w of model.items){w.metricIds=w.metricDefaultsVersion===2?w.metricIds.filter(id=>metric(id)?.available):unique([...DEFAULT_METRICS,...catalogue.metrics.filter(m=>m.available&&!m.collectFromNow&&m.id!=='price').map(m=>m.id)]).filter(id=>metric(id)?.available);w.metricDefaultsVersion=2;for(const row of w.rows){row.metrics=row.metrics.filter(id=>metric(id)?.available);if(!config.sources?.[row.source])row.source='bybit';}}
  $('search-exchange').innerHTML=Object.entries(config.sources||{bybit:{label:'Bybit'}}).map(([id,info])=>option(id,info.label||info.name||id,config.sources?.bybit_spot?'bybit_spot':'bybit')).join('');
  if(!raw){try{
   const legacy=account?.user?account.profile?.['zgua-market-workspace-v1']||localStorage.getItem('account:'+account.user.id+':zgua-market-workspace-v1'):localStorage.getItem('zgua-market-workspace-v1');
   if(legacy){model=normalize(JSON.parse(legacy));for(const w of model.items)for(const row of w.rows)row.height=Math.min(210,row.height);localSave();}
  }catch{}}
  $('search-exchange').innerHTML=exchangeOptions('bybit');$('pin-add-source').innerHTML=$('search-exchange').innerHTML;const menuActions=document.querySelector('.workspace-menu-actions');menuActions.hidden=false;$('workspace-menu').append(menuActions);
  $('workspace-save-state').textContent=recovered?'Recovered device draft · account workspace changed elsewhere':account?.user?'Account: '+(account.user.name||account.user.email||'signed in'):'This device';bind();rebuild();if(recovered&&canRecover)changed();requestAnimationFrame(tick);
  if(new URLSearchParams(location.search).get('bubbles')==='1')await MarketMovers.open();
  setInterval(()=>{if(document.hidden)return;refreshHeader();if($('workspace-movers'))MarketMovers.render($('workspace-movers'));for(const rt of runtimes.values())if(rt.visible||expanded?.rt===rt)loadRow(rt);},60000);
 }
 // Navigation must work before market data and account requests finish.
 let menuTimer;const logo=$('logo-menu');logo.onpointerenter=()=>{if(matchMedia('(hover:hover)').matches){clearTimeout(menuTimer);menuTimer=setTimeout(()=>menu(true),180);}};logo.onpointerleave=()=>{clearTimeout(menuTimer);menuTimer=setTimeout(()=>{if(!logo.contains(document.activeElement))menu(false);},200);};$('workspace-logo').onclick=()=>{clearTimeout(menuTimer);menu($('workspace-menu').hidden);};$('workspace-logo').onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();menu(true);$('workspace-menu').querySelector('a,button')?.focus();}};
 document.addEventListener('pointerdown',e=>{if(!logo.contains(e.target)){clearTimeout(menuTimer);menu(false);}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){clearTimeout(menuTimer);menu(false);}});
 init().catch(()=>{$('workspace-save-state').textContent='Workspace unavailable. Please refresh to retry.';});
})();
