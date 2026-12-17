(function(){
 'use strict';
 const $=id=>document.getElementById(id),view=$('context-quality');
 let pending=false,last=0;
 const utc=t=>new Date(t*1000).toISOString().slice(0,16).replace('T',' ');
 const latest=()=>[new Date().toISOString().slice(0,10),'2026-11-23'].sort()[0];
 $('quality-day').max=latest();$('quality-day').value=latest();
 const auditDays=document.createElement('select');auditDays.id='quality-audit-days';auditDays.setAttribute('aria-label','Saved audit dates');view.querySelector('.quality-toolbar').append(auditDays);auditDays.add(new Option('Saved audit dates',''));auditDays.disabled=true;auditDays.onchange=()=>{if(auditDays.value){$('quality-day').value=auditDays.value;load();}};
 function cells(host,rows,empty){host.replaceChildren();for(const row of rows.length?rows:[[empty]]){const tr=document.createElement('tr');for(const value of row){const td=document.createElement('td');if(value instanceof Node)td.append(value);else td.textContent=value;if(row.length===1)td.colSpan=3;tr.append(td);}host.append(tr);}}
 function link(time,span=60){const a=document.createElement('a');a.textContent=utc(time);if(time<Date.now()/1000-172800||time>Date.now()/1000)return a;const q=new URLSearchParams({source:'bybit',symbol:'BTCUSDT',timeframe:document.querySelector('[data-frame][aria-pressed=true]').dataset.frame,layout:'1',context:'1',contextTime:time,contextSpan:Math.min(span,14400)});a.href='/charts?'+q;a.title='Inspect chart interval';a.onclick=e=>{if(document.body.classList.contains('context-embedded')){e.preventDefault();window.parent.postMessage({type:'btc-context-focus',time,span:Math.min(span,14400)},location.origin);}};return a;}
 async function load(){
  if(pending)return;pending=true;$('quality-refresh').disabled=true;
  $('quality-status').textContent='Checking recorded development evidence...';
  try{
   const response=await fetch('/api/market-data/btc-context/quality?day='+encodeURIComponent($('quality-day').value),{signal:AbortSignal.timeout(20000)}),data=await response.json();
   if(!response.ok)throw Error(data.error||'Evidence unavailable');
   $('quality-status').textContent='Snapshot '+utc(data.asOf)+' UTC · '+data.expectedMinutes+' expected mature minutes'+(data.warnings.length?' · '+data.warnings.join(' · '):'');
   auditDays.replaceChildren(new Option('Saved audit dates',''));for(const day of data.knownAuditDays||[])auditDays.add(new Option(day,day));auditDays.disabled=!data.knownAuditDays?.length;
   $('quality-counts').replaceChildren();
   for(const [name,count] of Object.entries(data.counts)){const span=document.createElement('span');span.textContent=name+': '+count;$('quality-counts').append(span);}
   const delay=document.createElement('span');delay.textContent='Publication delay p95: '+(data.publicationDelaySeconds.p95===null?'unavailable':data.publicationDelaySeconds.p95.toFixed(1)+'s');$('quality-counts').append(delay);
   cells($('quality-disagreements'),data.disagreements.map(r=>[link(r.time),r.primaryTrades+' / '+r.shadowTrades,[['audit',r.auditReceiptVerified],['copies',r.auditCopiesVerified],['primary',r.primaryRecordVerified],['publication',r.publicationReceiptVerified]].map(([n,ok])=>n+': '+(ok?'verified':'NOT VERIFIED')).join(' · ')]),'No saved disagreements for this day; not proof of feed completeness');
   $('quality-evidence').replaceChildren();
   for(const r of data.disagreements){const details=document.createElement('details'),summary=document.createElement('summary'),p=document.createElement('p');summary.textContent=utc(r.time)+' UTC · audit evidence';p.textContent=r.audit+' · primary minus shadow buy '+r.buyDifferenceUSDT.toFixed(2)+' USDT / sell '+r.sellDifferenceUSDT.toFixed(2)+' USDT · published '+(r.publishedAt?utc(r.publishedAt)+' UTC':'unavailable')+' · cause '+r.cause.toLowerCase()+' · shadow original not re-read';details.append(summary,p);$('quality-evidence').append(details);}
   cells($('quality-gaps'),data.gaps.map(r=>[link(r.time,r.end-r.time),r.minutes,r.state]),'No missing or unusable minute groups in this snapshot');
   if(data.gapGroups>data.gaps.length)$('quality-status').textContent+=' · showing '+data.gaps.length+' of '+data.gapGroups+' groups';
   last=Date.now();
  }catch(e){$('quality-status').textContent=e.message+' · previous evidence retained';}
  finally{pending=false;$('quality-refresh').disabled=false;}
 }
 view.addEventListener('toggle',()=>{if(view.open&&Date.now()-last>=60000)load();});
 $('quality-day').onchange=load;$('quality-refresh').onclick=load;
})();
