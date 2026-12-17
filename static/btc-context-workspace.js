(function(root){
 'use strict';
 const STEPS={'15m':900,'1h':3600,'4h':14400};
 function focusRange(time,span,step,first,last,now=Date.now()/1000){
  if(![time,span,step,first,last].every(Number.isFinite)||time<now-172800||time>now||span<0||span>14400||!Object.values(STEPS).includes(step)||last<=first||time+span<first||time>last+step)return null;
  const width=Math.min(Math.max(span+step*8,step*12),last-first),center=time+span/2;
  const from=Math.max(first,Math.min(center-width/2,last-width));
  return {from,to:from+width};
 }
 if(typeof module!=='undefined'&&module.exports){module.exports={focusRange};return;}
 let getPane,frame,aside,button,status,opened=false,linked=false,pending=null,bound=null,receiving=false;
 const eligible=p=>p?.sourceSelect.value==='bybit'&&p.symbolSelect.value==='BTCUSDT'&&Boolean(STEPS[p.timeframeSelect.value]);
 const send=data=>frame?.contentWindow?.postMessage(data,location.origin);
 function pushRange(){
  const p=getPane();if(!opened||!linked||!eligible(p)||!p.historyLoaded)return;
  const range=p.chart.timeScale().getVisibleRange();
  if(range&&Number.isFinite(range.from)&&Number.isFinite(range.to)&&range.to>range.from)send({type:'btc-context-range',range});
 }
 function navigate(p,range){
  p.viewRevision=(p.viewRevision||0)+1;p.liveLogicalRange=null;
  if(p.rangeSyncFrame!==null)cancelAnimationFrame(p.rangeSyncFrame);
  p.rangeSyncFrame=null;p.pendingRangeSyncSource=null;
  p.rangeInteraction={chart:p.chart,until:performance.now()+500};
  p.chart.timeScale().setVisibleRange(range);
  for(const item of p.indicatorCharts||[])item.chart.timeScale().setVisibleRange(range);
 }
 function focus(data){
  const p=getPane();if(!eligible(p))return;
  if(!p.historyLoaded){pending=data;return;}
  const candles=p.candles||[],first=candles[0]?.time,last=candles.at(-1)?.time;
  const range=focusRange(data.time,data.span,STEPS[p.timeframeSelect.value],first,last);
  if(!range){status.textContent='Event outside loaded candle coverage';send({type:'btc-context-focus-result',message:status.textContent});return;}
  receiving=true;
  try{
   navigate(p,range);
   const candle=candles.filter(c=>c.time<=data.time).at(-1);
   if(candle)p.chart.setCrosshairPosition(candle.close,candle.time,p.series);
  }finally{receiving=false;}
  status.textContent='Focused '+new Date(data.time*1000).toISOString().slice(0,16).replace('T',' ')+' UTC';
  send({type:'btc-context-focus-result',message:status.textContent});pending=null;
 }
 function setOpen(value){
  const pane=getPane(),range=pane?.chart.timeScale().getVisibleRange(),revision=pane?.viewRevision;
  opened=value;aside.hidden=!value||!eligible(getPane());
  aside.parentElement.classList.toggle('btc-context-open',!aside.hidden);
  button.setAttribute('aria-expanded',String(!aside.hidden));
  const url=new URL(location.href);if(value)url.searchParams.set('context','1');else for(const key of ['context','contextTime','contextSpan'])url.searchParams.delete(key);history.replaceState(history.state,'',url);
  if(value&&!frame.src){frame.src='/btc-context?embed=1&timeframe='+getPane().timeframeSelect.value;}
  if(!value)pending=null;
  ready(getPane());
  root.dispatchEvent(new Event('resize'));
  if(range)requestAnimationFrame(()=>requestAnimationFrame(()=>{if(pane!==getPane()||pane.viewRevision!==revision)return;receiving=true;try{navigate(pane,range);}finally{receiving=false;}}));
 }
 function ready(pane){
  if(!button||pane!==getPane())return;
  const ok=eligible(pane);button.disabled=!ok;button.title=ok?'BTC Context':'BTC Context requires Bybit BTCUSDT at 15m, 1h or 4h';
  aside.hidden=!opened||!ok;aside.parentElement.classList.toggle('btc-context-open',!aside.hidden);button.setAttribute('aria-expanded',String(!aside.hidden));
  const sidebarButton=document.getElementById('chart-sidebar-toggle'),sidebar=document.getElementById('chart-right-sidebar');
  const sidebarVisible=aside.hidden&&!sidebar.hidden;sidebarButton.setAttribute('aria-expanded',String(sidebarVisible));sidebarButton.title=sidebarVisible?'Close sidebar':'Open sidebar';sidebarButton.setAttribute('aria-label',sidebarButton.title);
  if(!ok){linked=false;return;}
  if(opened){const url=new URL(location.href);url.searchParams.set('timeframe',pane.timeframeSelect.value);history.replaceState(history.state,'',url);}
  if(opened&&!frame.src)frame.src='/btc-context?embed=1&timeframe='+pane.timeframeSelect.value;
  send({type:'btc-context-market',frame:pane.timeframeSelect.value});
  if(bound!==pane.chart){
   bound=pane.chart;
   pane.chart.timeScale().subscribeVisibleTimeRangeChange(range=>{
    if(!opened||!linked||receiving||!eligible(getPane())||bound!==pane.chart||!range||!Number.isFinite(range.from)||!Number.isFinite(range.to))return;
    send({type:'btc-context-range',range});
   });
  }
  if(pending)focus(pending);
  pushRange();
 }
 function start(access){
  getPane=access;
  const workspace=document.querySelector('.charts-workspace');if(!workspace)return;
  button=document.createElement('button');button.id='chart-context-toggle';button.type='button';button.title='BTC Context';button.setAttribute('aria-label','Toggle BTC Context');button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','chart-btc-context');button.innerHTML='<i data-lucide="panel-right-open"></i><span>BTC Context</span>';
  document.getElementById('chart-sidebar-toggle').before(button);
  aside=document.createElement('aside');aside.id='chart-btc-context';aside.hidden=true;
  aside.innerHTML='<header><h2>BTC Context</h2><a href="/btc-context" title="Open BTC Context separately" aria-label="Open BTC Context separately"><i data-lucide="external-link"></i></a><button type="button" title="Close BTC Context" aria-label="Close BTC Context"><i data-lucide="x"></i></button></header><p role="status"></p><iframe title="BTC market context" referrerpolicy="same-origin"></iframe>';
  workspace.append(aside);frame=aside.querySelector('iframe');status=aside.querySelector('p');
  button.onclick=()=>setOpen(!opened);aside.querySelector('button').onclick=()=>setOpen(false);
  document.getElementById('chart-sidebar-toggle').addEventListener('click',()=>{if(opened){setOpen(false);document.getElementById('chart-sidebar-toggle').setAttribute('aria-expanded','false');}},true);
  frame.onload=()=>ready(getPane());
  root.addEventListener('message',event=>{
   if(event.origin!==location.origin||event.source!==frame.contentWindow||!opened||!eligible(getPane()))return;
   const data=event.data;if(!data||typeof data!=='object')return;
   if(data.type==='btc-context-ready')ready(getPane());
   if(data.type==='btc-context-close'){setOpen(false);button.focus();return;}
   if(data.type==='btc-context-focus')focus(data);
   if(data.type==='btc-context-sync'){linked=data.enabled===true;pushRange();}
   if(data.type==='btc-context-frame'&&Object.hasOwn(STEPS,data.frame)&&data.frame!==getPane().timeframeSelect.value){getPane().timeframeSelect.value=data.frame;getPane().timeframeSelect.dispatchEvent(new Event('change',{bubbles:true}));}
   if(data.type==='btc-context-range'&&linked){
    const p=getPane(),r=data.range,first=p.candles?.[0]?.time,last=p.candles?.at(-1)?.time;
    if(!r||![r.from,r.to,first,last].every(Number.isFinite)||r.to<=r.from||r.to<first||r.from>last)return;
    const range={from:Math.max(first,r.from),to:Math.min(last,r.to)};if(range.to<=range.from)return;
    receiving=true;try{navigate(p,range);}finally{receiving=false;}
   }
  });
  const params=new URLSearchParams(location.search),time=Number(params.get('contextTime')),span=Number(params.get('contextSpan')||0);
  if(params.has('contextTime')&&Number.isFinite(time)&&Number.isFinite(span))pending={time,span};
  opened=params.get('context')==='1';ready(getPane());
  root.lucide?.createIcons();
 }
 root.BtcContextWorkspace={start,ready};
})(typeof window!=='undefined'?window:globalThis);
