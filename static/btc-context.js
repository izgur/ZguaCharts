(function(){
 'use strict';
 const COLORS=['#7ac9ae','#edbe68'];
 const DETAILS={price:'Bybit BTCUSDT perpetual closes, not a global spot index. Only closed candles are shown.',oi:'Outstanding linear contracts in BTC, not bullish positions or traded volume.',
  cvd:'Cumulative taker buy minus sell USDT notional, separately for spot and perpetual. Resets at UTC midnight, loaded coverage start and after missing intervals. Separate line segments never bridge a reset. Only complete closed intervals are included; this is not a full-history CVD or a trading signal.',
  vwap:'Bybit perpetual trade-notional / BTC quantity, using complete minute aggregates, not candle typical-price estimates. Session starts at 00:00 UTC; anchor is an explicit UTC minute. Every minute from the start must be present. Missing coverage stops that curve; no restart pretending to retain the original anchor. Closed interval endpoints only; anchor within the latest 48 hours.',
  'oi-change':'Percentage change between adjacent collected OI observations. Gaps are excluded, not bridged.',
  liquidations:'Reported Bybit BTCUSDT perpetual liquidation events, not a predicted heatmap. Red bars below zero represent LONG positions liquidated; blue bars above zero represent SHORT positions liquidated. Bar magnitude is reported BTC size × bankruptcy price: a reference USDT notional, not market fill price or realized loss. Faded bars are partial intervals; gaps and pre-collection history are not zero. Coverage tracks our subscription, not guaranteed exchange-wide completeness. The feed has no unique event ID; identical reported occurrences are retained, not silently deduplicated.',
  pressure:'100 × (taker buy notional − taker sell notional) / total notional. +100 means all reported buying; −100 means all selling. Each point requires every complete minute in its interval. Spot and perpetual use separate subscriptions. Missing flow is not neutral flow.',
  funding:'Actual funding observations in percent per event, not annualized rates. No funding event is copied into missing intervals.',basis:'100 × (perpetual close / matching spot close − 1). This premium is not funding, a correlation score, or a forecast.'};
 function clampRange(range,limits){
  if(!range||!limits||limits.to<=limits.from)return null;
  const width=Math.min(Math.max(range.to-range.from,1),limits.to-limits.from);
  const from=Math.max(limits.from,Math.min(range.from,limits.to-width));return {from,to:from+width};
 }
 if(typeof module!=='undefined'&&module.exports){module.exports={clampRange};return;}
 const $=id=>document.getElementById(id), charts=new Map();
 const PANEL_NAMES={price:'BTC perpetual price',oi:'Open interest','oi-change':'Open-interest change',pressure:'Spot / perpetual pressure',liquidations:'Reported BTC liquidations',cvd:'Spot / perpetual CVD',vwap:'Perpetual VWAP',funding:'Funding',basis:'Perpetual / spot basis'};
 const PREF_KEY='zgua-btc-context-layout-v1',embedded=document.body.classList.contains('context-embedded'),params=new URLSearchParams(location.search);
 let stored;try{const text=localStorage.getItem(PREF_KEY);stored=text&&text.length<8192?JSON.parse(text):null;}catch{}
 const prefs=window.BtcContextPreferences.normalise(stored),hidden=new Set(prefs.hidden);
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const VIEW_KEY='zgua-btc-context-views-v1',Views=window.BtcContextViews;
 function readViews(){try{const text=localStorage.getItem(VIEW_KEY);return Views.normalise(text&&text.length<=16384?JSON.parse(text):null);}catch{return Views.normalise(null);}}
 let views=readViews(),viewTimer=null,viewStorageFailed=false;
 let frame=['15m','1h','4h'].includes(params.get('timeframe'))?params.get('timeframe'):prefs.frame,anchor=prefs.anchor,busy=false,linking=false,payload,grid=[],leader=null,sharedRange=null,syncFrame=0,queuedFrame=null,selectedEvent=null,activeRequest=null;
 let inspectedTime=null,pinned=false;
 let archived=null,liveBeforeReview=null,journal,comparing=false;
 const Inspection=window.BtcContextInspection;
 const profile={longTasks:0,longTaskMs:0};
 try{new PerformanceObserver(list=>{for(const entry of list.getEntries()){profile.longTasks++;profile.longTaskMs+=entry.duration;}}).observe({type:'longtask',buffered:true});}catch{}
 function displayProfile(){const host=$('context-profile');host.replaceChildren();const metrics={'Request / JSON':profile.requestMs?.toFixed(1)+' ms','Draw submission':profile.drawMs?.toFixed(1)+' ms','Next animation frame':profile.frameMs?.toFixed(1)+' ms','Server response':profile.serverTiming||'Unavailable','Response cache':profile.cache||'Unavailable','Plotted observations':profile.points??0,'Canvas elements':document.querySelectorAll('canvas').length,'Observed long tasks':profile.longTasks,'Long task total':profile.longTaskMs.toFixed(1)+' ms'};if(performance.memory)metrics['Browser JS heap estimate']=(performance.memory.usedJSHeapSize/1048576).toFixed(1)+' MiB';for(const [name,value]of Object.entries(metrics)){const term=document.createElement('dt'),description=document.createElement('dd');term.textContent=name;description.textContent=value;host.append(term,description);}}
 function eventSelection(){const links=[...$('context-events').querySelectorAll('a')],index=links.findIndex(a=>a.dataset.event===selectedEvent);for(const a of links){if(a.dataset.event===selectedEvent)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current');}const previous=$('context-event-newer'),next=$('context-event-older');if(previous)previous.disabled=index<=0;if(next)next.disabled=!links.length||index===links.length-1;}
 const eventHeader=document.querySelector('[data-context-section="events"] header');
 for(const [id,icon,title,delta]of [['context-event-newer','chevron-up','Newer event',-1],['context-event-older','chevron-down','Older event',1]]){const button=document.createElement('button');button.id=id;button.type='button';button.title=title;button.setAttribute('aria-label',title);button.innerHTML='<i data-lucide="'+icon+'"></i>';button.onclick=()=>{const links=[...$('context-events').querySelectorAll('a')],index=links.findIndex(a=>a.dataset.event===selectedEvent),target=links[Math.max(0,index<0?0:index+delta)];if(target){target.focus({preventScroll:true});target.click();target.scrollIntoView({block:'nearest'});}};eventHeader.append(button);}
 $('context-events').addEventListener('keydown',e=>{if(!['ArrowUp','ArrowDown'].includes(e.key)||!e.target.matches('a'))return;e.preventDefault();const links=[...$('context-events').querySelectorAll('a')],index=links.indexOf(e.target),target=links[index+(e.key==='ArrowUp'?-1:1)];target?.focus();});
 $('context-sync').checked=prefs.sync;
 const send=data=>{if(embedded&&window.parent!==window)window.parent.postMessage(data,location.origin);};
 function save(){if(archived)return;try{localStorage.setItem(PREF_KEY,JSON.stringify({version:1,frame,anchor,sync:$('context-sync').checked,hidden:[...hidden]}));$('context-preferences-status').textContent='';}catch{$('context-preferences-status').textContent='Local preferences unavailable';}}
 function chartLink(event){const shownFrame=event&&payload?payload.frame:frame,q=new URLSearchParams({source:'bybit',symbol:'BTCUSDT',timeframe:shownFrame,layout:'1',context:'1'});if(event){q.set('contextTime',event.time);q.set('contextSpan',event.kind.includes('bucket')?({'15m':900,'1h':3600,'4h':14400}[shownFrame]):0);}return '/charts?'+q;}
 function links(){for(const b of $('context-frames').children)b.setAttribute('aria-pressed',String(b.dataset.frame===frame));$('context-charts').href=chartLink();$('context-charts').lastChild.textContent='Chart + Context';}
 const jump=document.createElement('select');jump.id='context-jump';jump.setAttribute('aria-label','Jump to chart panel');document.querySelector('.context-options').append(jump);
 jump.onchange=()=>{const rt=charts.get(jump.value);if(rt&&!rt.section.hidden){rt.section.focus({preventScroll:true});rt.section.scrollIntoView({block:'start',behavior:'auto'});}jump.value='';};
 function layout(){for(const [id,rt] of charts)rt.section.hidden=hidden.has(id);for(const section of document.querySelectorAll('[data-context-section]'))section.hidden=hidden.has(section.dataset.contextSection);jump.replaceChildren(new Option('Chart panel',''));for(const [id,rt]of charts)if(!rt.section.hidden)jump.add(new Option(rt.panel.name,id));}
 function options(data){const host=$('context-panel-options');if(host.children.length)return;for(const item of [...data.panels,{id:'positioning',name:'Price & OI context'},{id:'events',name:'Context timeline'}]){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=!hidden.has(item.id);input.dataset.panel=item.id;input.onchange=()=>{captureViews();if(input.checked)hidden.delete(item.id);else hidden.add(item.id);layout();save();requestAnimationFrame(()=>{applySync();});};label.append(input,document.createTextNode(item.name));host.append(label);}}
 function sources(panel){
  return panel.series.flatMap((s,i)=>{
   const chunks=[];let chunk=[];
   for(const p of s.data){if(p.breakBefore&&chunk.length){chunks.push(chunk);chunk=[];}chunk.push(p);}
   if(chunk.length)chunks.push(chunk);
   if(!chunks.length)chunks.push([]);
   return chunks.map((data,n)=>({s,i,data,last:n===chunks.length-1}));
  });
 }
 function values(rt,times){rt.lines.forEach((line,i)=>{const points=new Map(rt.sources[i].data.map(p=>[p.time,p]));line.setData(times.map(time=>points.get(time)||{time}));});}
 function table(id,rows,empty){const host=$(id);host.replaceChildren();for(const row of rows.length?rows:[[empty]]){const tr=document.createElement('tr');for(const value of row){const td=document.createElement('td');if(value instanceof Node)td.append(value);else td.textContent=value;if(row.length===1)td.colSpan=4;tr.append(td);}host.append(tr);}}
 const utc=t=>new Date(t*1000).toISOString().slice(5,16).replace('T',' ');
 const fmt=(v,unit)=>Number.isFinite(v)?new Intl.NumberFormat(undefined,{maximumFractionDigits:unit.includes('%')?4:2}).format(v)+(unit.includes('%')?'%':' '+unit):'Unavailable';
 function inspectionCrosshairs(){
  linking=true;
  try{for(const rt of charts.values()){
   if(!rt.chart)continue;
   const index=rt.sources.findIndex(s=>s.data.some(p=>p.time===inspectedTime));
   const point=index>=0?rt.sources[index].data.find(p=>p.time===inspectedTime):null;
   if(point)rt.chart.setCrosshairPosition(point.value,point.time,rt.lines[index]);else rt.chart.clearCrosshairPosition();
  }}finally{linking=false;}
 }
 function inspectionRender(){
  if(!payload)return;
  $('inspection-time').textContent=(Number.isFinite(inspectedTime)?new Date(inspectedTime*1000).toISOString().replace('T',' ').replace('.000Z',' UTC'):'No timestamp selected')+(pinned?' · Pinned':'');
  if(Number.isFinite(inspectedTime)&&![...$('inspection-select').options].some(option=>option.value===String(inspectedTime)))$('inspection-select').add(new Option(new Date(inspectedTime*1000).toISOString().replace('T',' ').replace('.000Z',''),String(inspectedTime)));
  $('inspection-select').value=inspectedTime===null?'':String(inspectedTime);
  const rows=Inspection.inspect(payload,inspectedTime);
  table('inspection-values',rows.map(p=>[p.panelName+' / '+p.series,p.interval,fmt(p.value,p.unit),
   [p.value===null?'Unavailable':'Recorded',p.partial?'Partial interval':'',p.segmentStart?'Segment start':'',p.sourceStale?'Stale source':''].filter(Boolean).join(' · ')]),'No timestamp selected');
  for(const [id,rt]of charts){const readout=rt.section.querySelector('.context-inspected');if(!readout)continue;readout.hidden=inspectedTime===null;
   readout.textContent=rows.filter(p=>p.panel===id).map(p=>p.series+' · '+fmt(p.value,p.unit)+(p.partial?' · partial':'')+(p.segmentStart?' · segment start':'')+(p.sourceStale?' · stale source':'')).join(' | ');
  }
 }
 function inspectMoment(time){
  if(!Number.isFinite(time)||!payload)return;
  if(pinned){inspectionCrosshairs();return;}
  if(time===inspectedTime)return;
  inspectedTime=time;inspectionRender();inspectionCrosshairs();
 }
 function inspectionSnapshot(){
  const select=$('inspection-select'),times=Inspection.times(payload);
  select.replaceChildren(new Option('No timestamp selected',''));
  for(const time of times)select.add(new Option(new Date(time*1000).toISOString().replace('T',' ').replace('.000Z',''),String(time)));
  if(!times.includes(inspectedTime))inspectedTime=times.at(-1)??null;
  select.disabled=!times.length;inspectionRender();
 }
 $('inspection-select').onchange=e=>{if(pinned)return;inspectedTime=e.target.value===''?null:Number(e.target.value);inspectionRender();inspectionCrosshairs();};
 function pinControls(){
  const button=$('inspection-pin');button.setAttribute('aria-pressed',String(pinned));button.title=button.ariaLabel=pinned?'Release pinned snapshot':'Pin displayed snapshot';
  button.innerHTML='<i data-lucide="'+(pinned?'pin-off':'pin')+'"></i>';window.lucide?.createIcons();
  $('inspection-state').textContent=(archived?'Saved observation · ':'')+(pinned?'Pinned · snapshot '+new Date(payload.asOf*1000).toISOString():'Snapshot released');
  $('inspection-select').disabled=pinned||!Inspection.times(payload).length;pendingControls(false);$('context-refresh').disabled=pinned||!!archived||comparing;$('context-retry').disabled=pinned||!!archived||comparing;
  inspectionRender();inspectionCrosshairs();
 }
 $('inspection-pin').onclick=()=>{
  if(busy||!payload)return;pinned=!pinned;pinControls();
  if(!pinned&&queuedFrame){const next=queuedFrame;queuedFrame=null;changeFrame(next,false);}
 };
 $('inspection-export').onclick=()=>{
  if(!payload||busy)return;
  try{
   const data=Inspection.exported(payload,inspectedTime,pinned,hidden,Date.now()),blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;link.download='BTCUSDT-context-'+payload.frame+'-'+new Date(payload.asOf*1000).toISOString().replace(/[:.]/g,'-')+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   $('inspection-state').textContent=(pinned?'Pinned · ':'')+'Snapshot export prepared';
  }catch{$('inspection-state').textContent=(pinned?'Pinned · ':'')+'Snapshot export unavailable';}
 };
 function allTimes(){return [...new Set([...charts.values()].filter(rt=>!rt.section.hidden).flatMap(rt=>rt.grid))].sort((a,b)=>a-b);}
 function syncRanges(range){
  sharedRange=clampRange(range,limits());if(!sharedRange)return;
  linking=true;try{for(const rt of charts.values())if(rt.chart)rt.chart.timeScale().setVisibleLogicalRange(sharedRange);}finally{linking=false;}
 }
 function limits(){
  const histories=payload.panels.filter(p=>!hidden.has(p.id)).flatMap(p=>p.series.map(s=>s.data).filter(d=>d.length>1));
  if(!histories.length)return null;
  const from=Math.max(...histories.map(d=>d[0].time)),to=Math.min(...histories.map(d=>d.at(-1).time));
  return to>from?{from:grid.indexOf(from),to:grid.indexOf(to)}:null;
 }
 function persistViews(){
  if(!payload||archived)return;const latest=viewStorageFailed?Views.normalise(views):readViews();for(const [key,value]of Object.entries(views.frames))if(!Object.hasOwn(latest.frames,key))latest.frames[key]=value;latest.frames[payload.frame]=views.frames[payload.frame];views=Views.normalise(latest);
  try{localStorage.setItem(VIEW_KEY,JSON.stringify(views));viewStorageFailed=false;}catch{viewStorageFailed=true;$('context-preferences-status').textContent='Local view storage unavailable';}
 }
 function captureViews(synced=$('context-sync').checked){
  if(!payload||!charts.size||archived)return;
  const entry=views.frames[payload.frame]||{panels:{},sync:null};entry.savedAt=Date.now()/1000;
  if(synced){const rt=[...charts.values()].find(rt=>rt.chart&&!rt.section.hidden);const range=rt&&Views.timeWindow(rt.chart.timeScale().getVisibleLogicalRange(),grid);if(range)entry.sync=range;}
  else for(const [id,rt]of charts){if(!rt.chart||rt.section.hidden)continue;const range=Views.timeWindow(rt.chart.timeScale().getVisibleLogicalRange(),rt.grid);if(range)entry.panels[id]=range;}
  views.frames[payload.frame]=entry;persistViews();
 }
 function scheduleViews(){clearTimeout(viewTimer);viewTimer=setTimeout(()=>captureViews(),200);}
 function applySync(){
  if(!payload)return;
  leader=null;const entry=archived?null:views.frames[payload.frame];
  grid=allTimes();linking=true;
  try{for(const rt of charts.values()){
   if(!rt.chart)continue;
   const times=$('context-sync').checked?grid:rt.grid;
   values(rt,times);
   const range=!$('context-sync').checked&&Views.logicalWindow(entry?.panels[rt.panel.id],times);
   if(range)rt.chart.timeScale().setVisibleLogicalRange(range);else rt.chart.timeScale().fitContent();
  }if($('context-sync').checked){const bounds=limits(),saved=Views.logicalWindow(entry?.sync||entry?.panels.price,grid);if(bounds)syncRanges(saved||bounds);}else sharedRange=null;}
  finally{linking=false;leader=null;}
  if($('context-sync').checked)requestAnimationFrame(()=>{if($('context-sync').checked)syncRanges(sharedRange||limits());});
 }
 function draw(data){
  captureViews();leader=null;
  payload=data;
  for(const panel of data.panels){
   let rt=charts.get(panel.id);
   if(!rt){
    const section=document.createElement('section');section.className='context-panel';section.dataset.id=panel.id;section.tabIndex=-1;section.setAttribute('aria-labelledby','context-heading-'+panel.id);
    section.innerHTML='<header><h2></h2><span class="metadata"></span></header><div class="context-legend"></div><div class="context-chart"></div><details><summary>Source & interpretation</summary><p></p></details>';
    section.querySelector('h2').textContent=panel.name;section.querySelector('h2').id='context-heading-'+panel.id;section.querySelector('details p').textContent=DETAILS[panel.id];$('context-panels').append(section);
    const readout=document.createElement('p');readout.className='context-inspected';readout.hidden=true;section.querySelector('.context-legend').after(readout);
    const values=document.createElement('details');values.className='context-values';values.innerHTML='<summary>Recent values</summary><div class="context-table-wrap"><table><caption class="sr-only"></caption><thead></thead><tbody></tbody></table></div>';section.append(values);
    rt={section,host:section.querySelector('.context-chart'),lines:[],panel};charts.set(panel.id,rt);
    if(panel.id==='vwap'){
     const control=document.createElement('div');control.className='vwap-anchor';
     control.innerHTML='<label for="context-anchor">Anchor UTC</label><input id="context-anchor" type="datetime-local" step="60" required><button id="context-anchor-apply" title="Apply anchor" aria-label="Apply anchor"><i data-lucide="check"></i></button><button id="context-anchor-clear" title="Clear anchor" aria-label="Clear anchor"><i data-lucide="rotate-ccw"></i></button>';
     rt.host.before(control);
     if(anchor)$('context-anchor').value=new Date(anchor*1000).toISOString().slice(0,16);
     $('context-anchor-apply').onclick=()=>{if(busy)return;const input=$('context-anchor');if(!input.value){input.reportValidity();return;}const t=Date.parse(input.value+'Z')/1000;if(!Number.isFinite(t)||t%60||t<Date.now()/1000-172800||t>Date.now()/1000-135){input.setCustomValidity('Choose a completed UTC minute within the last 48 hours');input.reportValidity();return;}input.setCustomValidity('');anchor=t;save();refresh();};
     $('context-anchor').oninput=e=>e.target.setCustomValidity('');
     $('context-anchor-clear').onclick=()=>{if(busy)return;anchor=null;$('context-anchor').value='';save();refresh();};
     window.lucide?.createIcons();
    }
   }
   rt.panel=panel;rt.grid=[...new Set(panel.series.flatMap(s=>s.data.map(p=>p.time)))].sort((a,b)=>a-b);
   const step={'15m':900,'1h':3600,'4h':14400}[panel.interval];
   if(step&&rt.grid.length){const start=rt.grid[0],end=rt.grid.at(-1);rt.grid=Array.from({length:Math.floor((end-start)/step)+1},(_,i)=>start+i*step);}
   const limited=panel.id==='vwap'&&!panel.series[0].data.some(p=>p.time>=Math.floor((data.asOf-75)/step)*step);
   const metadata=rt.section.querySelector('.metadata');metadata.textContent=panel.interval+' · '+(archived?'Saved · ':'')+(panel.stale?'Stale / unavailable':limited?'Coverage limited':panel.id==='liquidations'?(archived?'Captured · ':'Collecting · ')+panel.reportedEvents+' reported events':archived?'Recorded at capture':'Current snapshot');metadata.classList.toggle('stale',panel.stale||limited);
   metadata.title=panel.updated?'Updated '+new Date(panel.updated*1000).toISOString():'No collected snapshot';
   const legend=rt.section.querySelector('.context-legend');legend.replaceChildren();
   for(const [i,s] of panel.series.entries()){
    const span=document.createElement('span');span.style.setProperty('--color',s.color||COLORS[i]);span.dataset.pattern=i===1&&panel.id!=='liquidations'?'dashed':'solid';const last=s.data.at(-1),reset=s.data.filter(p=>p.breakBefore).at(-1);span.textContent=s.name+' · '+fmt(panel.id==='liquidations'&&last?Math.abs(last.value):last?.value,panel.unit)+(last?.partial?' · partial':'')+(panel.id==='cvd'&&reset?' · since '+utc(reset.time)+' UTC':'')+(panel.id==='vwap'&&last?' · through '+utc(last.time)+' UTC':'');legend.append(span);
   }
   const count=panel.series.reduce((n,s)=>n+s.data.length,0);
   const all=panel.series.flatMap(s=>s.data.map(p=>p.time));
   rt.host.setAttribute('role','img');rt.host.setAttribute('aria-label',panel.name+' · '+count+' recorded observations. Recent values are available in the adjacent table.');
   const recent=rt.section.querySelector('.context-values');recent.querySelector('caption').textContent=panel.name+' · latest 12 recorded timestamps · UTC';
   const head=document.createElement('tr');for(const name of ['UTC',...panel.series.map(s=>s.name)]){const th=document.createElement('th');th.scope='col';th.textContent=name;head.append(th);}recent.querySelector('thead').replaceChildren(head);
   recent.querySelector('tbody').replaceChildren();const points=panel.series.map(s=>new Map(s.data.map(p=>[p.time,p])));
   for(const t of [...new Set(all)].sort((a,b)=>b-a).slice(0,12)){const tr=document.createElement('tr');for(const value of [new Date(t*1000).toISOString().slice(0,16).replace('T',' '),...points.map(m=>{const p=m.get(t);return p?fmt(p.value,panel.unit)+(p.partial?' · partial':'')+(p.breakBefore?' · segment start':''):'Unavailable';})]){const td=document.createElement('td');td.textContent=value;tr.append(td);}recent.querySelector('tbody').append(tr);}
   if(!all.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=panel.series.length+1;td.textContent='No recorded observations';tr.append(td);recent.querySelector('tbody').append(tr);}
   rt.section.querySelector('details p').textContent=DETAILS[panel.id]+(all.length?' Coverage: '+new Date(Math.min(...all)*1000).toISOString()+' to '+new Date(Math.max(...all)*1000).toISOString()+'. '+count+' observations.':' No collected observations in this window.');
   if(panel.id==='liquidations')rt.section.querySelector('details p').textContent+=' '+panel.completeBuckets+' complete and '+panel.partialBuckets+' partial intervals. '+(panel.warnings||[]).join(' · ');
   if(!count){if(!rt.chart){rt.host.classList.add('empty');rt.host.textContent=panel.id==='liquidations'&&!panel.stale?'Collecting · no reported liquidation events yet':'No collected history in this window';}else{for(const line of rt.lines)rt.chart.removeSeries(line);rt.lines=[];rt.sources=[];rt.signature=null;}continue;}
   if(!rt.chart){
    rt.host.replaceChildren();rt.host.classList.remove('empty');
    rt.chart=LightweightCharts.createChart(rt.host,{autoSize:true,layout:{background:{color:'#101518'},textColor:'#b9cbd5',fontSize:12},grid:{vertLines:{color:'#253139'},horzLines:{color:'#253139'}},rightPriceScale:{minimumWidth:92},timeScale:{timeVisible:true,secondsVisible:false,rightOffset:0},localization:{locale:'en-GB'},crosshair:{mode:0},...(motion.matches?{kineticScroll:{mouse:false,touch:false}}:{})});
    rt.host.addEventListener('pointerdown',()=>leader=rt);rt.host.addEventListener('wheel',()=>leader=rt,{passive:true});
    rt.chart.timeScale().subscribeVisibleLogicalRangeChange(range=>{
     if(linking||!range||leader!==rt)return;
     scheduleViews();if(!$('context-sync').checked)return;
     sharedRange=range;if(syncFrame)return;
     syncFrame=requestAnimationFrame(()=>{syncFrame=0;if($('context-sync').checked){syncRanges(sharedRange);const times=grid,from=times[Math.max(0,Math.floor(sharedRange.from))],to=times[Math.min(times.length-1,Math.ceil(sharedRange.to))];if(Number.isFinite(from)&&Number.isFinite(to))send({type:'btc-context-range',range:{from,to}});}});
    });
    rt.chart.subscribeCrosshairMove(event=>{
     if(linking)return;if(pinned){inspectionCrosshairs();return;}inspectMoment(event.time);
    });
    rt.chart.subscribeClick(event=>{if(!linking)inspectMoment(event.time);});
   }
   rt.sources=sources(panel);
   const signature=rt.sources.map(s=>s.i+':'+(s.data[0]?.time??'empty')).join('|');
   if(rt.signature!==signature){for(const line of rt.lines)rt.chart.removeSeries(line);rt.lines=[];rt.signature=signature;
    for(const {s,i,last} of rt.sources)rt.lines.push(rt.chart.addSeries(panel.id==='liquidations'?LightweightCharts.HistogramSeries:LightweightCharts.LineSeries,{color:s.color||COLORS[i],lineWidth:2,...(panel.id!=='liquidations'?{lineStyle:i===1?LightweightCharts.LineStyle.Dashed:LightweightCharts.LineStyle.Solid}:{}),priceLineVisible:false,lastValueVisible:panel.id!=='liquidations'&&last,lineVisible:panel.id!=='funding',pointMarkersVisible:['funding','cvd','vwap'].includes(panel.id),pointMarkersRadius:2,priceFormat:{type:'custom',formatter:v=>['liquidations','cvd'].includes(panel.id)?new Intl.NumberFormat('en-GB',{notation:'compact',maximumFractionDigits:1}).format(v):fmt(v,panel.unit),minMove:panel.unit==='USDT'?.01:.0001}}));
   }
  }
  layout();options(data);
  // Timestamp windows remain meaningful when rolling coverage adds/removes bars.
  applySync();
  $('context-status').textContent=(archived?'Saved observation · ':'')+data.frame+' snapshot '+new Date(data.asOf*1000).toLocaleString()+' · '+(data.warnings.length?data.warnings.join(' · '):'Bybit public data');
  $('positioning-state').textContent=data.positioningStale?'Stale snapshot':'';
  table('context-positioning',(data.positioning||[]).slice().reverse().map(p=>[utc(p.time),fmt(p.priceChange,'%'),fmt(p.oiChange,'%'),p.label]),frame==='15m'?'Select 1h or 4h for matched OI snapshots':'No matching consecutive price / OI observations');
  const focusedEvent=document.activeElement?.closest('#context-events a')?.dataset.event;
  table('context-events',(data.events||[]).map(p=>{const link=document.createElement('a');link.href=chartLink(p);link.textContent=utc(p.time);link.dataset.event=p.kind+'|'+p.time;link.title='Focus chart on '+p.kind;link.setAttribute('aria-label',p.kind+' at '+utc(p.time)+' UTC');link.onclick=e=>{selectedEvent=link.dataset.event;eventSelection();if(embedded){e.preventDefault();$('context-event-status').textContent='Focusing '+utc(p.time)+' UTC...';send({type:'btc-context-focus',time:p.time,span:p.kind.includes('bucket')?{'15m':900,'1h':3600,'4h':14400}[payload.frame]:0});}};return [link,p.kind,fmt(p.value,p.unit),(p.partial?'Partial interval':'Observed')+(p.stale?' · stale source':'')];}),'No reported events in the collected window');
  eventSelection();if(focusedEvent){const target=[...$('context-events').querySelectorAll('a')].find(a=>a.dataset.event===focusedEvent);target?.focus({preventScroll:true});}
  const coverage=data.panels.map(p=>({name:p.name,...window.BtcContextPreferences.coverage(p,data.asOf)})),counts={};for(const p of coverage)counts[p.state]=(counts[p.state]||0)+1;
  $('context-coverage-status').textContent=Object.entries(counts).map(([state,count])=>count+' '+state.toLowerCase()).join(' · ');
  table('context-coverage',coverage.map(p=>[p.name,p.state,p.latest===null?'—':utc(p.latest),p.updated===null?'—':utc(p.updated)]),'No coverage snapshot');
  inspectionSnapshot();
 }
 function requestState(state,message){
  $('context-request').dataset.state=state;$('context-request-message').textContent=message;$('context-retry').hidden=state!=='error';
  if(!charts.size&&!$('context-panels').children.length){for(const [id,name]of Object.entries(PANEL_NAMES)){const section=document.createElement('section');section.className='context-panel context-placeholder';section.dataset.placeholder=id;section.hidden=hidden.has(id);const header=document.createElement('header'),title=document.createElement('h2');title.textContent=name;header.append(title);const text=document.createElement('p');text.className='context-request-state';section.append(header,text);$('context-panels').append(section);}}
  for(const section of $('context-panels').children){section.setAttribute('aria-busy',String(state==='loading'));let text=section.querySelector('.context-request-state');if(!text){text=document.createElement('p');text.className='context-request-state';section.querySelector('header').after(text);}text.hidden=state==='ready';text.textContent=state==='loading'?(payload?'Refreshing '+frame+' · showing '+payload.frame+' snapshot':'Loading '+frame+' snapshot...'):(payload?'Update unavailable · showing '+payload.frame+' snapshot':'Snapshot unavailable');}
 }
 function validSnapshot(data){
  return data&&data.frame===frame&&Number.isFinite(data.asOf)&&Array.isArray(data.warnings)&&Array.isArray(data.panels)&&data.panels.length===Object.keys(PANEL_NAMES).length&&new Set(data.panels.map(p=>p.id)).size===data.panels.length&&data.panels.every(p=>Object.hasOwn(PANEL_NAMES,p.id)&&typeof p.unit==='string'&&Array.isArray(p.series)&&p.series.every(s=>Array.isArray(s.data)&&s.data.every(v=>Number.isFinite(v.time)&&Number.isFinite(v.value))))&&Array.isArray(data.events)&&Array.isArray(data.positioning);
 }
 function pendingControls(pending){for(const control of document.querySelectorAll('#context-frames button,.vwap-anchor input,.vwap-anchor button,#context-layout-reset,#context-reset-view'))control.disabled=pending||pinned||!!archived||comparing;for(const id of ['inspection-pin','inspection-export'])$(id).disabled=pending||!payload;$('context-sync').disabled=!!archived;journal?.update();}
 async function refresh(){
  if(busy||pinned||archived||comparing)return;busy=true;$('context-refresh').disabled=true;$('context-retry').disabled=true;
  pendingControls(true);
  const controller=new AbortController();activeRequest=controller;
  const retained=()=>payload?'Last '+payload.frame+' snapshot retained.':'No snapshot loaded yet.';
  requestState('loading','Loading '+frame+' snapshots...'+(payload?' '+retained():''));
  const slow=setTimeout(()=>{$('context-request-message').textContent='Taking longer than usual... '+retained();},4000),timeout=setTimeout(()=>controller.abort(new DOMException('Snapshot timeout','TimeoutError')),15000);
  try{
   if(!navigator.onLine)throw Error('offline');
   const started=performance.now(),response=await fetch('/api/market-data/btc-context?interval='+frame+(anchor===null?'':'&anchor='+anchor),{signal:controller.signal});
   if(!response.ok)throw Error('http');const data=await response.json();if(controller.signal.aborted)throw controller.signal.reason;if(!validSnapshot(data))throw Error('invalid');
   profile.requestMs=performance.now()-started;profile.serverTiming=response.headers.get('Server-Timing');profile.cache=response.headers.get('X-Context-Cache');profile.points=data.panels.reduce((n,p)=>n+p.series.reduce((m,s)=>m+s.data.length,0),0);
   if(payload&&payload.frame!==data.frame){captureViews();for(const rt of charts.values()){rt.chart?.remove();rt.section.remove();}charts.clear();leader=null;sharedRange=null;}
   for(const placeholder of document.querySelectorAll('.context-placeholder'))placeholder.remove();
   const before=performance.now();draw(data);requestState('ready','');profile.drawMs=performance.now()-before;requestAnimationFrame(()=>{profile.frameMs=performance.now()-before;displayProfile();});
  }catch(error){const reason=!navigator.onLine?'You are offline.':controller.signal.reason?.name==='TimeoutError'?'Loading timed out.':error.message==='invalid'||error instanceof SyntaxError?'Snapshot response was invalid.':'Snapshots could not be loaded.';requestState('error',reason+' '+retained());}
  finally{clearTimeout(slow);clearTimeout(timeout);activeRequest=null;busy=false;$('context-refresh').disabled=comparing;$('context-retry').disabled=comparing;pendingControls(false);if(queuedFrame){const next=queuedFrame;queuedFrame=null;queueMicrotask(()=>changeFrame(next,false));}}
 }
 $('context-refresh').onclick=refresh;
 $('context-retry').onclick=refresh;
 window.addEventListener('offline',()=>{if(archived)return;if(activeRequest)activeRequest.abort();else requestState('error','You are offline. '+(payload?'Last '+payload.frame+' snapshot retained.':'No snapshot loaded yet.'));});
 window.addEventListener('online',()=>{if(!busy&&$('context-request').dataset.state==='error')$('context-request-message').textContent='Connection restored. Retry to load snapshots.';});
 $('context-sync').onchange=()=>{captureViews(!$('context-sync').checked);save();send({type:'btc-context-sync',enabled:$('context-sync').checked});if(payload)applySync();};
 $('context-reset-view').onclick=()=>{if(busy||!payload)return;clearTimeout(viewTimer);delete views.frames[payload.frame];persistViews();sharedRange=null;for(const rt of charts.values())rt.chart?.priceScale('right').applyOptions({autoScale:true});applySync();if($('context-sync').checked){const range=Views.timeWindow(sharedRange,grid);if(range)send({type:'btc-context-range',range});}};
 window.addEventListener('pagehide',()=>{clearTimeout(viewTimer);captureViews();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)captureViews();});
 window.addEventListener('resize',()=>{if($('context-sync').checked&&sharedRange)requestAnimationFrame(()=>syncRanges(sharedRange));});
 async function changeFrame(value,notify=true){if(archived)return;if(pinned||comparing){if(['15m','1h','4h'].includes(value))queuedFrame=value;return;}if(!['15m','1h','4h'].includes(value)||busy||value===frame)return;captureViews();frame=value;const url=new URL(location.href);url.searchParams.set('timeframe',frame);history.replaceState(history.state,'',url);save();links();if(notify)send({type:'btc-context-frame',frame});await refresh();}
 $('context-frames').onclick=event=>{const button=event.target.closest('[data-frame]');if(button)changeFrame(button.dataset.frame);};
 $('context-frames').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;const buttons=[...$('context-frames').querySelectorAll('button:not(:disabled)')],i=buttons.indexOf(e.target);if(i<0)return;e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length].focus();});
 motion.addEventListener('change',()=>{for(const rt of charts.values())rt.chart?.applyOptions({kineticScroll:{mouse:false,touch:!motion.matches}});});
 $('context-layout-reset').onclick=()=>{if(busy)return;captureViews();hidden.clear();anchor=null;$('context-sync').checked=false;send({type:'btc-context-sync',enabled:false});for(const input of $('context-panel-options').querySelectorAll('input'))input.checked=true;const input=$('context-anchor');if(input)input.value='';layout();save();if(payload)applySync();refresh();};
 window.addEventListener('message',event=>{if(!embedded||event.origin!==location.origin||event.source!==window.parent||!event.data||typeof event.data!=='object')return;const data=event.data;
  if(data.type==='btc-context-market'){if(busy)queuedFrame=data.frame;else changeFrame(data.frame,false);send({type:'btc-context-sync',enabled:$('context-sync').checked});}
  if(data.type==='btc-context-focus-result'&&typeof data.message==='string')$('context-event-status').textContent=data.message.slice(0,150);
  if(data.type==='btc-context-range'&&$('context-sync').checked&&payload){const r=data.range;if(!r||![r.from,r.to].every(Number.isFinite)||r.to<=r.from)return;const from=grid.findIndex(t=>t>=r.from),end=grid.findIndex(t=>t>=r.to);if(from<0)return;syncRanges({from,to:end<0?grid.length-1:end});}
 });
 const menu=$('context-nav'),trigger=$('context-menu');
 const toggle=open=>{menu.hidden=!open;trigger.setAttribute('aria-expanded',String(open));};
 trigger.onclick=()=>toggle(menu.hidden);trigger.parentElement.onpointerenter=()=>{if(matchMedia('(hover:hover)').matches)toggle(true);};trigger.parentElement.onpointerleave=()=>toggle(false);
 document.addEventListener('pointerdown',e=>{if(!trigger.parentElement.contains(e.target))toggle(false);});document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(!menu.hidden){toggle(false);trigger.focus();}else if(!e.target.closest('input,select,textarea')){const details=e.target.closest('details[open]');if(details){details.open=false;details.querySelector('summary')?.focus();}else if(embedded){e.preventDefault();send({type:'btc-context-close'});}}});
 function clearCharts(){for(const rt of charts.values()){rt.chart?.remove();rt.section.remove();}charts.clear();for(const placeholder of document.querySelectorAll('.context-placeholder'))placeholder.remove();payload=undefined;leader=null;sharedRange=null;}
 function reviewObservation(entry){
  if(busy)return;
  if(!archived){clearTimeout(viewTimer);captureViews();liveBeforeReview={payload,frame,anchor,pinned,inspectedTime,hidden:[...hidden],sync:$('context-sync').checked};}
  archived=entry.id;clearCharts();queuedFrame=null;frame=entry.data.snapshot.frame;anchor=entry.data.snapshot.anchor??null;pinned=true;hidden.clear();for(const id of entry.data.hiddenPanels)hidden.add(id);$('context-sync').checked=false;send({type:'btc-context-sync',enabled:false});
  draw(entry.data.snapshot);inspectedTime=entry.data.selectedTime;for(const input of $('context-panel-options').querySelectorAll('input'))input.checked=!hidden.has(input.dataset.panel);
  requestState('ready','');links();$('context-charts').hidden=true;$('context-review').hidden=false;$('context-review-status').textContent='Saved observation · captured '+new Date(payload.asOf*1000).toISOString();pinControls();
 }
 $('context-review-return').onclick=()=>{
  if(!archived||busy)return;const previous=liveBeforeReview;clearCharts();archived=null;liveBeforeReview=null;frame=previous.frame;anchor=previous.anchor;pinned=previous.pinned;inspectedTime=previous.inspectedTime;hidden.clear();for(const id of previous.hidden)hidden.add(id);$('context-sync').checked=previous.sync;send({type:'btc-context-sync',enabled:previous.sync});$('context-review').hidden=true;$('context-charts').hidden=false;links();
  if(previous.payload){draw(previous.payload);inspectedTime=previous.inspectedTime;requestState('ready','');pinControls();}else{pinned=false;pendingControls(false);refresh();}
  for(const input of $('context-panel-options').querySelectorAll('input'))input.checked=!hidden.has(input.dataset.panel);
 };
 journal=window.mountBtcContextJournal({canSave:()=>!!payload&&pinned&&!busy,busy:()=>busy,capture:()=>payload&&pinned&&!busy?Inspection.exported(payload,inspectedTime,true,hidden,Date.now()):null,open:reviewObservation,comparisonActive:value=>{comparing=value;pendingControls(busy);$('context-refresh').disabled=busy||pinned||!!archived||comparing;$('context-retry').disabled=busy||pinned||!!archived||comparing;if(!comparing&&!pinned&&!archived&&queuedFrame&&!busy){const next=queuedFrame;queuedFrame=null;changeFrame(next,false);}}});
 links();window.lucide?.createIcons();refresh().then(()=>{send({type:'btc-context-ready'});send({type:'btc-context-sync',enabled:$('context-sync').checked});});setInterval(()=>{if(!document.hidden)refresh();},60000);
})();
