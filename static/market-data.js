(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const preferenceKey = 'zgua-market-data-preferences';
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icons = () => window.lucide?.createIcons();
  const flags = [['free','Free API'],['no-key','No API key'],['history','Historical data'],['realtime','Real-time'],['websocket','WebSocket'],['paid','Paid API']];
  const accessNames = {free:'Free API',paid:'Paid API',unknown:'Check provider',library:'Charting library',opensource:'Open source'};
  let catalogue, activeTab='directory', group='all', favouritesOnly=false, descending=false;
  let account=null, saveTimer, refreshTimer, chartRuntime, generation=0, charts=[], payloads=new Map(), selected=new Set(['price','oi']), favourites=new Set();
  let syncing=false, savedRange=null, viewContext='', viewMode='panels', helpTimer, hideHelpTimer;
  let expanded=null, expandAnimation=null, deferredDraw=false, modalPending=null, expandedControls=[];
  const readings=new Map();
  const performanceCache=new Map(),performancePending=new Map();
  async function renderPerformance(row) {
    const host=$('metric-performance'),status=$('metric-performance-note'),symbol=$('market-symbol').value;
    const unit=['funding','basis','buyshare','btcd','ethd','btcethd','usdtd'].includes(row.id)?'pp':['sentiment','iv','cvd'].includes(row.id)?'points':'%';
    MarketPerformance.render(host,MarketPerformance.calculate([],unit));
    status.textContent=row.available?'Loading available daily history...':row.reason;
    if(!row.available)return;
    const key=row.id+':'+symbol;
    try{
      let snapshot=performanceCache.get(key);
      if(!snapshot||Date.now()-snapshot.loaded>300000){
        if(!performancePending.has(key))performancePending.set(key,api('/api/market-data/series?'+new URLSearchParams({metric:row.id,symbol,interval:'1d',days:'0'})).then(payload=>{const result={payload,loaded:Date.now()};performanceCache.set(key,result);while(performanceCache.size>24)performanceCache.delete(performanceCache.keys().next().value);return result;}).finally(()=>performancePending.delete(key)));
        snapshot=await performancePending.get(key);
      }
      if($('metric-help').hidden||$('metric-help').dataset.metric!==key)return;
      MarketPerformance.render(host,MarketPerformance.calculate(snapshot.payload.series[0].data,unit));
      status.textContent=(unit==='%'?'Percentage change':unit==='pp'?'Change in percentage points':'Change in points / reported units')+' · available daily observations'+(snapshot.payload.stale?' · stale snapshot':'');
    }catch{if($('metric-help').dataset.metric===key)status.textContent='Daily history unavailable for this dataset.';}
  }
  const MAX_DATASETS=8;
  const palette=['#54c9b0','#f0cc65','#ef8794','#7eb9ed','#d9a3df','#aac58c','#f1ab6c','#81d5e6','#8fc3a1','#d0b49d','#aeb7fc','#e6a4c5','#adc3db','#cdcf82'];
  const metricMeta=id=>catalogue.metrics.find(row=>row.id===id);
  const metricColor=id=>palette[catalogue.metrics.filter(row=>row.available).findIndex(row=>row.id===id)%palette.length]||'#7a868f';
  function sourceLink(row) {
    if(row.id==='price')return 'https://www.bybit.com/trade/usdt/'+$('market-symbol').value;
    if(row.id==='iv')return 'https://www.deribit.com/statistics/'+$('market-symbol').value.replace('USDT','')+'/volatility-index';
    return row.chartUrl;
  }
  async function api(url, options={}) {
    const response=await fetch(url,options);
    const json=await response.json();
    if (!response.ok) throw new Error(json.error || 'Request unavailable.');
    return json;
  }
  function preferences() {return {favourites:[...favourites],selected:[...selected],symbol:$('market-symbol').value,interval:$('market-interval').value,days:$('market-days').value,viewMode};}
  function applyPreferences(value) {
    if (!value || typeof value!=='object') return;
    favourites=new Set((Array.isArray(value.favourites)?value.favourites:[]).filter(id=>catalogue.sources.some(row=>row.id===id)));
    if (Array.isArray(value.selected)) selected=new Set(value.selected.filter(id=>catalogue.metrics.some(row=>row.id===id&&row.available)).slice(0,MAX_DATASETS));
    if(['panels','overlay'].includes(value.viewMode))viewMode=value.viewMode;
    for (const field of ['symbol','interval','days']) {
      const input=$('market-'+field);
      if ([...input.options].some(option=>option.value===String(value[field]))) input.value=String(value[field]);
    }
  }
  async function savePreferences() {
    const value=preferences(), localKey=account?.user?'account:'+account.user.id+':'+preferenceKey:preferenceKey;
    localStorage.setItem(localKey,JSON.stringify(value));
    if (!account?.user) return;
    try {
      // Merge only our document into the latest snapshot; CAS rejects concurrent writes.
      const fresh=await api('/api/account/session');
      if (fresh.user?.id!==account.user.id) throw new Error('Account changed. Reload before saving.');
      const profile={...fresh.profile,[preferenceKey]:JSON.stringify(value)};
      await api('/api/account/profile',{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':fresh.csrf},body:JSON.stringify({profile,revision:fresh.revision})});
      $('save-state').textContent='Saved to account';
    } catch(error) {$('save-state').textContent='Saved on this device · '+error.message;}
  }
  function changed(){clearTimeout(saveTimer);saveTimer=setTimeout(savePreferences,650);}
  function renderDirectory() {
    const query=$('source-search').value.trim().toLowerCase();
    const filters=[...$('access-filters').querySelectorAll('input:checked')].map(input=>input.value);
    const rows=catalogue.sources.filter(row=>(group==='all'||row.group===group)&&(!favouritesOnly||favourites.has(row.id))&&
      (!query||(row.name+' '+row.group+' '+row.capabilities.join(' ')).toLowerCase().includes(query))&&
      filters.every(flag=>flag==='free'||flag==='paid'?row.access===flag:row.capabilities.includes(flag)))
      .sort((a,b)=>(descending?-1:1)*a.name.localeCompare(b.name));
    $('source-rows').innerHTML=rows.map(row=>{
      const supported=row.metrics.filter(id=>catalogue.metrics.find(metric=>metric.id===id)?.available);
      const addTitle=supported.length?'Add to Data Explorer':row.metrics.length?'Free API key required in server settings':'Integration not available';
      return `<tr><td><button class="source-star" data-favourite="${row.id}" aria-label="Favourite ${escape(row.name)}" aria-pressed="${favourites.has(row.id)}" title="Favourite"><i data-lucide="star"></i></button></td><td><span class="source-name">${escape(row.name)}</span><span class="source-note">${escape(row.note)}</span></td><td><div class="capabilities">${row.capabilities.map(flag=>`<span>${escape(flag.replaceAll('-',' '))}</span>`).join('')||'<span>Not verified</span>'}</div></td><td class="access-${row.access}">${accessNames[row.access]}</td><td><div class="actions"><a href="${row.chartUrl}" target="_blank" rel="noopener noreferrer" title="Open ${escape(row.name)} chart"><i data-lucide="external-link"></i>Open Chart</a>${row.docsUrl?`<a href="${row.docsUrl}" target="_blank" rel="noopener noreferrer" title="API documentation"><i data-lucide="book-open"></i>API Docs</a>`:'<button disabled title="No verified documentation link"><i data-lucide="book-open"></i></button>'}<button class="add-source" data-add-source="${row.id}" ${supported.length?'':'disabled'} title="${addTitle}"><i data-lucide="plus"></i>Add to ZguaCharts</button></div></td></tr>`;
    }).join('');
    $('source-count').textContent=rows.length+' / '+catalogue.sources.length+' sources';
    $('directory-status').textContent=rows.length?'':'No sources match these filters.';
    $('favourites-only').setAttribute('aria-pressed',String(favouritesOnly));icons();
  }
  function renderMetrics() {
    $('metric-list').innerHTML=catalogue.metrics.filter(row=>row.available).map(row=>`<div class="metric-choice ${selected.has(row.id)?'is-selected':''}" style="--metric-color:${metricColor(row.id)}"><label class="legend-toggle" data-help="${row.id}"><input type="checkbox" value="${row.id}" ${selected.has(row.id)?'checked':''} ${row.available?'':'disabled'} aria-label="${escape(row.name)}"><i class="legend-swatch"></i><span class="metric-name">${escape(row.name)}</span><b data-legend-value="${row.id}"></b><small data-legend-z="${row.id}"></small></label><button type="button" class="legend-info" data-help="${row.id}" aria-label="About ${escape(row.name)}" title="Dataset details"><i data-lucide="info"></i></button></div>`).join('');
    $('metric-count').textContent=selected.size+' / '+MAX_DATASETS;
    icons();updateLegend();
  }
  function updateLegend(time) {
    for(const row of catalogue.metrics){
      const label=document.querySelector(`[data-legend-value="${row.id}"]`);if(!label)continue;
      const normalized=viewMode==='overlay'?charts.find(item=>item.metric==='comparison')?.payload.series.find(series=>series.metric===row.id):null;
      const series=readings.get(row.id)?.series[0];
      const point=time?series?.data.find(point=>point.time===time):series?.data.at(-1);
      label.textContent=series?number(point?.value,series.unit)+(series.unit.includes('%')?'':' '+series.unit):'—';
      const snapshot=readings.get(row.id);
      label.title=series?series.unit+' · '+(point?new Date(point.time*1000).toLocaleString():'No observation at this time')+' · '+(snapshot.stale?'Stale snapshot':'Updated '+new Date(snapshot.updated*1000).toLocaleString()):row.reason||'Snapshot unavailable';
      label.classList.toggle('stale',snapshot?.stale===true);
      const z=document.querySelector(`[data-legend-z="${row.id}"]`),zPoint=time?normalized?.data.find(point=>point.time===time):normalized?.data.at(-1);
      if(z){z.textContent=selected.has(row.id)&&normalized?number(zPoint?.value,'z-score')+' σ':'';z.title='Standard deviations, not the original value';}
    }
  }
  function closeHelp(){clearTimeout(helpTimer);clearTimeout(hideHelpTimer);$('metric-help').hidden=true;}
  function showHelp(button) {
    clearTimeout(hideHelpTimer);
    const row=metricMeta(button.dataset.help),g=row.guide,help=$('metric-help');
    help.innerHTML=`<div class="help-heading"><h2>${escape(row.name)}</h2><button data-close-help aria-label="Close explanation"><i data-lucide="x"></i></button></div><p>${escape(g.description)}</p><h3>Constructive context</h3><p>${escape(g.constructive)}</p><h3>Risk context</h3><p>${escape(g.risk)}</p><h3>Limits & interpretation</h3><p>${escape(g.caveat)}</p><small>${escape(row.unit)} · ${escape(row.available?'Collected dataset':row.reason)}</small><a href="${escape(sourceLink(row))}" target="_blank" rel="noopener noreferrer">${escape(row.sourceName)}<i data-lucide="external-link"></i></a>`;
    help.dataset.metric=row.id+':'+$('market-symbol').value;
    const performance=document.createElement('section');performance.className='performance-block';performance.innerHTML='<h3>Performance</h3><div id="metric-performance"></div><p class="performance-note" id="metric-performance-note"></p>';help.append(performance);renderPerformance(row);
    help.hidden=false;icons();
    const rect=button.getBoundingClientRect(),width=help.offsetWidth;
    help.style.left=Math.max(8,Math.min(rect.left,innerWidth-width-8))+'px';
    help.style.top=Math.max(8,Math.min(rect.bottom+8,innerHeight-help.offsetHeight-8))+'px';
  }
  async function ensureChartRuntime() {
    if (!chartRuntime) chartRuntime=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='/static/lightweight-charts.standalone.production.js';
      script.onload=resolve;script.onerror=()=>{chartRuntime=null;reject(new Error('Chart runtime unavailable.'));};document.head.append(script);
    });
    return chartRuntime;
  }
  function destroyCharts(){if(expanded)closeExpanded(false);for(const item of charts)item.chart.remove();charts=[];}
  function expandedTransform(rect) {
    return `translate(${rect.left}px,${rect.top}px) scale(${rect.width/innerWidth},${rect.height/innerHeight})`;
  }
  function openExpanded(item,host,animate=true) {
    if(expanded)return;
    closeHelp();
    const panel=host.closest('.dataset-panel'),rect=panel.getBoundingClientRect(),placeholder=document.createElement('div');
    placeholder.className='expanded-placeholder';placeholder.style.height=rect.height+'px';
    const range=item.chart.timeScale().getVisibleLogicalRange();
    expanded={item,host,panel,placeholder,children:[...panel.children],closing:false,openedAt:performance.now()};
    panel.before(placeholder);
    panel.append(...expanded.children.filter(child=>child!==host),host);
    if(item.metric==='comparison'){
      const legend=document.createElement('div');legend.className='overlay-legend expanded-legend';
      legend.innerHTML=item.payload.series.map((row,i)=>`<span><i style="background:${row.color}"></i>${escape(row.name)} <b data-expanded-legend="${i}">${number(row.data.at(-1)?.value,'z-score')} σ</b></span>`).join('');
      host.before(legend);
    }
    $('expanded-content').replaceChildren(panel);
    $('expanded-context').textContent=$('market-symbol').value.replace('USDT','')+' · '+$('market-interval').selectedOptions[0].textContent+' · '+$('market-days').selectedOptions[0].textContent;
    const title=item.metric==='comparison'?'Standardized comparison':metricMeta(item.metric).name;
    $('expanded-chart').setAttribute('aria-label',title+' chart');
    if(!expandedControls.length)for(const node of [document.querySelector('.explorer-toolbar'),$('metric-legend'),$('metric-help')]){const slot=document.createComment('Explorer control position');node.before(slot);expandedControls.push({node,slot});$('expanded-options').append(node);}
    if(!$('expanded-chart').open)$('expanded-chart').showModal();document.body.classList.add('chart-expanded');modalPending=null;
    if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)expandAnimation=document.querySelector('.expanded-sheet').animate([{transform:expandedTransform(rect),opacity:.75},{transform:'none',opacity:1}],{duration:340,easing:'cubic-bezier(.2,.8,.2,1)'});
    requestAnimationFrame(()=>requestAnimationFrame(()=>{if(expanded?.item===item&&range)item.chart.timeScale().setVisibleLogicalRange(range);}));
    if(animate)$('expanded-close').focus();
  }
  function restoreExpandedControls(){for(const {node,slot} of expandedControls)slot.replaceWith(node);expandedControls=[];}
  function closeExpanded(animate=true,stayOpen=false) {
    if(!expanded){if($('expanded-chart').open&&!stayOpen){modalPending=null;restoreExpandedControls();$('expanded-chart').close();document.body.classList.remove('chart-expanded');}return;}
    const current=expanded;
    if(animate&&current.closing)return;
    current.closing=true;expandAnimation?.cancel();
    const finish=()=>{
      if(expanded!==current)return;
      const range=current.item.chart.timeScale().getVisibleLogicalRange();
      current.panel.querySelector('.expanded-legend')?.remove();current.panel.append(...current.children);current.placeholder.replaceWith(current.panel);
      expanded=null;
      if(!stayOpen){modalPending=null;restoreExpandedControls();$('expanded-chart').close();document.body.classList.remove('chart-expanded');current.host.focus({preventScroll:true});}
      requestAnimationFrame(()=>requestAnimationFrame(()=>{if(charts.includes(current.item)&&range)current.item.chart.timeScale().setVisibleLogicalRange(range);}));
      if(deferredDraw&&!stayOpen){deferredDraw=false;drawCharts();}
    };
    if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      expandAnimation=document.querySelector('.expanded-sheet').animate([{transform:'none',opacity:1},{transform:expandedTransform(current.placeholder.getBoundingClientRect()),opacity:.65}],{duration:220,easing:'cubic-bezier(.4,0,.8,.2)'});
      expandAnimation.finished.then(finish,()=>{});
    }else finish();
  }
  function number(value,unit) {
    if (value===undefined) return '—';
    const format=new Intl.NumberFormat(undefined,{maximumFractionDigits:unit.includes('%')?6:unit.includes('ratio')?4:Math.abs(value)>0&&Math.abs(value)<1?6:2,notation:Math.abs(value)>1000000?'compact':'standard'});
    return format.format(value)+(unit.includes('%')?'%':'');
  }
  function drawCharts() {
    if(expanded){deferredDraw=true;return;}
    destroyCharts();
    for(const label of document.querySelectorAll('[data-history]')){label.hidden=true;label.textContent='';}
    document.querySelector('.overlay-panel')?.remove();
    const timeline=[...new Set([...payloads.values()].flatMap(payload=>payload.series.flatMap(row=>row.data.map(point=>point.time))))].sort((a,b)=>a-b);
    const displayed=[...payloads];
    if(viewMode==='overlay'&&displayed.length){
      const normalized=[];
      const nonempty=displayed.flatMap(([,payload])=>payload.series).filter(row=>row.data.length);
      const overlapStart=Math.max(...nonempty.map(row=>row.data[0].time));
      const overlapEnd=Math.min(...nonempty.map(row=>row.data.at(-1).time));
      for(const [metric,payload] of displayed)for(const row of payload.series){
        const data=row.data.filter(point=>point.time>=overlapStart&&point.time<=overlapEnd);
        if(data.length<2)continue;
        const mean=data.reduce((sum,p)=>sum+p.value,0)/data.length;
        const deviation=Math.sqrt(data.reduce((sum,p)=>sum+(p.value-mean)**2,0)/data.length);
        normalized.push({metric,name:metricMeta(metric).name+(payload.series.length>1?' / '+row.name:''),color:row===payload.series[0]?metricColor(metric):palette[0],unit:'z-score',data:data.map(p=>({time:p.time,value:deviation?(p.value-mean)/deviation:0}))});
      }
      if(normalized.length){
      const panel=document.createElement('section');panel.className='dataset-panel overlay-panel';
      panel.innerHTML=`<div class="dataset-heading"><h2 title="Z-score over the shared coverage window; not percentage returns or correlation">Standardized comparison</h2><span data-value="comparison" hidden></span></div><div class="dataset-chart" data-chart="comparison"></div>`;
      $('data-panels').prepend(panel);
      displayed.unshift(['comparison',{series:normalized}]);
      }
    }
    for (const [metric,payload] of displayed) {
      const host=document.querySelector(`[data-chart="${metric}"]`);if(!host)continue;
      const colors=[metricColor(metric),...palette];
      const chart=LightweightCharts.createChart(host,{autoSize:true,layout:{background:{color:'#101417'},textColor:'#9aa9b2',fontSize:11,attributionLogo:true},grid:{vertLines:{color:'#252e33'},horzLines:{color:'#252e33'}},rightPriceScale:{minimumWidth:88},timeScale:{timeVisible:true,secondsVisible:false,fixLeftEdge:false,fixRightEdge:false},crosshair:{mode:0}});
      if(window.ChartLocalTime)chart.applyOptions(ChartLocalTime.options());
      const series=payload.series.map((row,index)=>{
        const options={color:row.color||colors[index%colors.length],lineWidth:2,pointMarkersVisible:row.data.length===1,pointMarkersRadius:4,priceLineVisible:false,lastValueVisible:metric!=='comparison'};
        const line=chart.addSeries?chart.addSeries(LightweightCharts.LineSeries,options):chart.addLineSeries(options);
        const values=new Map(row.data.map(point=>[point.time,point.value]));
        line.setData(timeline.map(time=>values.has(time)?{time,value:values.get(time)}:{time}));
        return {line,values,name:row.name,unit:row.unit};
      });
      const item={chart,series,metric,payload};charts.push(item);
      host.tabIndex=0;host.setAttribute('role','button');host.setAttribute('aria-haspopup','dialog');host.setAttribute('aria-label','Expand '+(metric==='comparison'?'comparison':metricMeta(metric).name)+' chart');
      let start=null,dragged=false;
      host.onpointerdown=event=>{start={x:event.clientX,y:event.clientY};dragged=false;};
      host.onpointermove=event=>{if(start&&Math.hypot(event.clientX-start.x,event.clientY-start.y)>6)dragged=true;};
      host.onclick=event=>{if(!dragged&&!expanded&&event.button===0)openExpanded(item,host);start=null;};
      host.ondblclick=event=>{if(expanded?.item===item&&performance.now()-expanded.openedAt>400){event.preventDefault();closeExpanded();}};
      host.onkeydown=event=>{if((event.key==='Enter'||event.key===' ')&&!expanded){event.preventDefault();openExpanded(item,host);}};
      if(savedRange)chart.timeScale().setVisibleRange(savedRange);else chart.timeScale().fitContent();
      chart.timeScale().subscribeVisibleLogicalRangeChange(range=>{
        if(syncing||!range)return;syncing=true;
        for(const other of charts)if(other!==item){const current=other.chart.timeScale().getVisibleLogicalRange();if(!current||Math.abs(current.from-range.from)>.01||Math.abs(current.to-range.to)>.01)other.chart.timeScale().setVisibleLogicalRange(range);}
        syncing=false;
      });
      chart.subscribeCrosshairMove(event=>{
        if(syncing)return;syncing=true;
        for(const other of charts){
          if(!other.series.length)continue;
          const sample=other.series[0].values.get(event.time);
          if(event.time&&sample!==undefined){if(other!==item)other.chart.setCrosshairPosition(sample,event.time,other.series[0].line);}
          else {if(other!==item)other.chart.clearCrosshairPosition();}
          const date=document.querySelector(`[data-date="${other.metric}"]`);if(date)date.textContent=event.time?new Date(Number(event.time)*1000).toLocaleString():'';
          const historical=document.querySelector(`[data-history="${other.metric}"]`);
          if(historical){historical.hidden=!event.time;historical.textContent=event.time?new Intl.DateTimeFormat(undefined,{day:'2-digit',month:'short',year:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(Number(event.time)*1000))+' · '+other.series.map(line=>number(line.values.get(event.time),line.unit)+(line.unit.includes('%')?'':' '+line.unit)).join(' / '):'';}
        }
        updateLegend(event.time);syncing=false;
        if(expanded?.item===item&&item.metric==='comparison')item.series.forEach((line,i)=>{const label=expanded.panel.querySelector(`[data-expanded-legend="${i}"]`);if(label)label.textContent=number(event.time?line.values.get(event.time):item.payload.series[i].data.at(-1)?.value,'z-score')+' σ';});
      });
    }
    updateLegend();
  }
  let explorerLoading=0;
  async function loadExplorer() {
    explorerLoading++;
    try{return await loadExplorerData();}finally{explorerLoading--;}
  }
  async function loadExplorerData() {
    const current=++generation;
    const modalMetric=expanded?.item.metric||modalPending;
    if(modalMetric){modalPending=modalMetric;closeExpanded(false,true);$('expanded-content').textContent='Updating collected data...';}
    const context=[$('market-symbol').value,$('market-interval').value,$('market-days').value].join(':');
    savedRange=context===viewContext&&charts.length?charts[0].chart.timeScale().getVisibleRange():null;
    viewContext=context;
    destroyCharts();payloads.clear();readings.clear();deferredDraw=false;
    const ids=[...selected].filter(id=>catalogue.metrics.find(row=>row.id===id)?.available);
    $('explorer-title').textContent=$('market-symbol').value.replace('USDT','')+' market context';
    const chartParams=new URLSearchParams({symbol:$('market-symbol').value,source:'bybit',timeframe:$('market-interval').value});
    $('context-chart-link').href='/charts?'+chartParams;
    document.querySelector('.market-header nav a:last-child').href=$('context-chart-link').href;
    $('explorer-empty').hidden=ids.length>0;
    $('data-panels').innerHTML=ids.map(id=>`<section class="dataset-panel" data-panel="${id}"><div class="dataset-heading"><h2>${escape(metricMeta(id).name)}</h2><span class="value" data-value="${id}"></span><a class="dataset-source" href="${escape(sourceLink(metricMeta(id)))}" target="_blank" rel="noopener noreferrer">${escape(metricMeta(id).sourceName)}<i data-lucide="external-link"></i></a><button class="remove-dataset" data-remove-metric="${id}" title="Remove dataset" aria-label="Remove ${escape(id)}"><i data-lucide="x"></i></button><span class="historical-reading" data-history="${id}" hidden></span></div><div class="loading" data-chart="${id}">Loading collected data...</div><div class="dataset-meta" data-meta="${id}"></div></section>`).join('');icons();
    updateLegend();
    const fetchIds=[...ids,...catalogue.metrics.filter(row=>row.available&&!selected.has(row.id)).map(row=>row.id)];
    $('explorer-status').textContent='Loading '+ids.length+' datasets';
    if(ids.length)await ensureChartRuntime();
    // Requests are independent but deliberately sequential: small Render instances
    // keep a worker thread available for ordinary chart/account traffic.
    let failures=0;
    for(const id of fetchIds){
      if(current!==generation||activeTab!=='explorer')return;
      const params=new URLSearchParams({metric:id,symbol:$('market-symbol').value,interval:$('market-interval').value,days:$('market-days').value});
      try{
        const payload=await api('/api/market-data/series?'+params);
        if(current!==generation||activeTab!=='explorer')return;
        readings.set(id,payload);updateLegend();
        if(!selected.has(id))continue;
        payloads.set(id,payload);
        const host=document.querySelector(`[data-chart="${id}"]`);host.className='dataset-chart';host.textContent='';
        const latest=payload.series[0].data.at(-1);document.querySelector(`[data-value="${id}"]`).textContent=number(latest?.value,payload.series[0].unit);
        document.querySelector(`[data-meta="${id}"]`).innerHTML=`<span title="${escape(payload.note)}">${escape(payload.series.map(row=>row.unit).join(' / '))}</span><span>${payload.coverage.points} observations</span><span>${payload.coverage.from?new Date(payload.coverage.from*1000).toLocaleDateString()+' – '+new Date(payload.coverage.to*1000).toLocaleDateString():'No observations'}</span><span>Updated ${new Date(payload.updated*1000).toLocaleString()}</span>${payload.stale?'<span class="stale">Snapshot stale</span>':''}`;
        drawCharts();
      }catch(error){
        if(current!==generation)return;failures++;
        const host=document.querySelector(`[data-chart="${id}"]`);if(host){host.className='dataset-error';host.textContent=error.message;}
      }
    }
    if(current===generation){
      const limited=[...payloads.values()].filter(p=>p.coverage.limited).map(p=>p.name);
      $('explorer-status').textContent=payloads.size+' datasets loaded'+(failures?' · '+failures+' unavailable':'')+(limited.length?' · Limited history: '+limited.join(', '):'')+' · no missing data substituted';
      for(const [id,payload] of payloads)if(payload.coverage.limited){const label=document.createElement('span');label.className='stale';label.textContent=payload.coverage.message;document.querySelector(`[data-meta="${id}"]`)?.append(label);}
    }
    if(current===generation&&modalMetric&&modalPending&&$('expanded-chart').open){const item=charts.find(row=>row.metric===modalMetric)||charts[0];if(item)openExpanded(item,document.querySelector(`[data-chart="${item.metric}"]`),false);else closeExpanded(false);}
  }
  function switchTab(tab) {
    closeHelp();
    activeTab=tab;
    for(const name of ['directory','explorer']){$(name+'-tab').setAttribute('aria-selected',String(name===tab));$(name+'-tab').tabIndex=name===tab?0:-1;$(name+'-view').hidden=name!==tab;}
    clearInterval(refreshTimer);
    if(tab==='explorer'){loadExplorer().catch(error=>$('explorer-status').textContent=error.message);refreshTimer=setInterval(()=>{if(!document.hidden&&!explorerLoading)loadExplorer().catch(()=>{});},60000);}
    else{generation++;destroyCharts();}
  }
  async function init() {
    catalogue=await api('/api/market-data/catalog');
    $('data-panels').before($('metric-legend'));
    $('expanded-close').onclick=()=>closeExpanded();
    $('expanded-exit').onclick=()=>closeExpanded();
    $('expanded-fit').onclick=()=>expanded?.item.chart.timeScale().fitContent();
    $('expanded-chart').addEventListener('cancel',event=>{event.preventDefault();closeExpanded();});
    $('explorer-title').after($('context-chart-link'));$('context-chart-link').hidden=false;
    $('source-groups').innerHTML=[{id:'all',name:'All sources'},...catalogue.groups].map(row=>`<button data-group="${row.id}" aria-pressed="${row.id==='all'}">${escape(row.name)}</button>`).join('');
    $('access-filters').innerHTML=flags.map(([id,name])=>`<label><input type="checkbox" value="${id}">${name}</label>`).join('');
    try{account=await api('/api/account/session');window.ZguaNavigation?.setUser(account.user);const raw=account.user?account.profile?.[preferenceKey]:localStorage.getItem(preferenceKey);if(raw)applyPreferences(JSON.parse(raw));$('save-state').textContent=account.user?'Account: '+account.user.name:'This device';}catch{/* Account service does not block the directory. */}
    const deepLink=new URLSearchParams(location.hash.slice(1));
    if(catalogue.groups.some(row=>row.id===deepLink.get('group')))group=deepLink.get('group');
    if(['free','paid'].includes(deepLink.get('api')))$('access-filters').querySelector(`input[value="${deepLink.get('api')}"]`).checked=true;
    if(deepLink.has('metrics'))applyPreferences({...preferences(),selected:deepLink.get('metrics').split(','),symbol:deepLink.get('symbol')||'BTCUSDT',interval:deepLink.get('interval')||'4h',days:deepLink.get('days')||'30',viewMode:deepLink.get('view')||'panels'});
    renderDirectory();renderMetrics();
    function setView(mode,persist=true){viewMode=mode;for(const name of ['panels','overlay'])$('view-'+name).setAttribute('aria-pressed',String(mode===name));if(expanded||modalPending)loadExplorer().catch(error=>$('explorer-status').textContent=error.message);else if(payloads.size)drawCharts();if(persist)changed();}
    setView(viewMode,false);
    for(const mode of ['panels','overlay'])$('view-'+mode).onclick=()=>setView(mode);
    $('comparison-preset').onchange=()=>{
      const groups={leverage:['price','oi','funding'],liquidity:['price','stablecoins','sentiment'],volatility:['price','iv','sentiment']};
      const ids=groups[$('comparison-preset').value];if(!ids)return;
      selected=new Set(ids);renderMetrics();changed();loadExplorer().catch(error=>$('explorer-status').textContent=error.message);
    };
    $('metric-list').onpointerover=event=>{const button=event.target.closest('[data-help]');if(!button||button.contains(event.relatedTarget))return;clearTimeout(helpTimer);clearTimeout(hideHelpTimer);helpTimer=setTimeout(()=>showHelp(button),550);};
    $('metric-list').onpointerout=event=>{const button=event.target.closest('[data-help]');if(!button||button.contains(event.relatedTarget))return;clearTimeout(helpTimer);hideHelpTimer=setTimeout(closeHelp,180);};
    $('metric-list').onfocusin=event=>{const button=event.target.closest('.legend-info');if(button)showHelp(button);};
    $('metric-list').onclick=event=>{const button=event.target.closest('.legend-info');if(button){event.preventDefault();showHelp(button);}};
    $('metric-help').onpointerenter=()=>clearTimeout(hideHelpTimer);
    $('metric-help').onpointerleave=()=>{hideHelpTimer=setTimeout(closeHelp,180);};
    $('metric-help').onclick=event=>{if(event.target.closest('[data-close-help]'))closeHelp();};
    document.addEventListener('pointerdown',event=>{if(!event.target.closest('[data-help],#metric-help'))closeHelp();});
    document.addEventListener('keydown',event=>{if(event.key==='Escape')closeHelp();});
    window.addEventListener('resize',closeHelp);window.addEventListener('scroll',closeHelp,{passive:true});
    $('source-search').oninput=renderDirectory;$('access-filters').onchange=renderDirectory;
    $('source-groups').onclick=event=>{const button=event.target.closest('[data-group]');if(!button)return;group=button.dataset.group;for(const item of $('source-groups').children)item.setAttribute('aria-pressed',String(item===button));renderDirectory();};
    $('favourites-only').onclick=()=>{favouritesOnly=!favouritesOnly;renderDirectory();};
    $('sort-sources').onclick=()=>{descending=!descending;renderDirectory();};
    $('reset-filters').onclick=()=>{group='all';favouritesOnly=false;$('source-search').value='';for(const input of $('access-filters').querySelectorAll('input'))input.checked=false;for(const button of $('source-groups').children)button.setAttribute('aria-pressed',String(button.dataset.group==='all'));renderDirectory();};
    $('source-rows').onclick=event=>{
      const favourite=event.target.closest('[data-favourite]');if(favourite){const id=favourite.dataset.favourite;favourites.has(id)?favourites.delete(id):favourites.add(id);renderDirectory();changed();return;}
      const add=event.target.closest('[data-add-source]');if(add){const row=catalogue.sources.find(item=>item.id===add.dataset.addSource);selected=new Set(['price',...row.metrics.filter(id=>catalogue.metrics.find(metric=>metric.id===id)?.available)].slice(0,MAX_DATASETS));renderMetrics();changed();switchTab('explorer');}
    };
    $('metric-list').onchange=event=>{const id=event.target.value;if(event.target.checked&&selected.size>=MAX_DATASETS){event.target.checked=false;$('explorer-status').textContent='Maximum eight datasets.';return;}event.target.checked?selected.add(id):selected.delete(id);event.target.closest('.metric-choice').classList.toggle('is-selected',event.target.checked);$('metric-count').textContent=selected.size+' / '+MAX_DATASETS;$('comparison-preset').value='custom';closeHelp();changed();loadExplorer().catch(error=>$('explorer-status').textContent=error.message);};
    $('data-panels').onclick=event=>{const button=event.target.closest('[data-remove-metric]');if(button){selected.delete(button.dataset.removeMetric);renderMetrics();changed();loadExplorer().catch(()=>{});}};
    for(const name of ['symbol','interval','days'])$('market-'+name).onchange=()=>{changed();loadExplorer().catch(error=>$('explorer-status').textContent=error.message);};
    $('share-view').onclick=async()=>{const p=new URLSearchParams({metrics:[...selected].join(','),symbol:$('market-symbol').value,interval:$('market-interval').value,days:$('market-days').value,view:viewMode});const url=location.origin+location.pathname+'#'+p;try{await navigator.clipboard.writeText(url);$('explorer-status').textContent='Comparison link copied.';}catch{$('explorer-status').textContent='Copy this comparison URL: '+url;}};
    for(const tab of ['directory','explorer'])$(tab+'-tab').onclick=()=>switchTab(tab);
    document.querySelector('[role=tablist]').onkeydown=event=>{if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();switchTab(activeTab==='directory'?'explorer':'directory');$(activeTab+'-tab').focus();}};
    if(deepLink.has('metrics'))switchTab('explorer');icons();
  }
  init().catch(error=>{$('directory-status').textContent=error.message;});
  window.addEventListener('pagehide',()=>{clearInterval(refreshTimer);generation++;destroyCharts();});
  window.addEventListener('pageshow',event=>{if(event.persisted&&catalogue)switchTab(activeTab);});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&activeTab==='explorer'&&!explorerLoading&&catalogue)loadExplorer().catch(()=>{});});
})();
