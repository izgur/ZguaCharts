(function(){
 'use strict';
 const $=id=>document.getElementById(id),view=$('context-health');let pending=false,last=0,loaded=false;
 const utc=t=>typeof t==='number'&&Number.isFinite(t)?new Date(t*1000).toISOString().slice(0,19).replace('T',' '):'Unavailable';
 function rows(id,items,labels){const body=$(id);body.replaceChildren();for(const item of items){const tr=document.createElement('tr');item.forEach((value,i)=>{const td=document.createElement('td');td.textContent=value;td.dataset.label=labels[i];tr.append(td);});body.append(tr);}}
 async function load(){
  if(pending)return;pending=true;$('health-refresh').disabled=true;view.setAttribute('aria-busy','true');$('health-status').textContent='Reading local evidence...';
  try{
   const response=await fetch('/api/market-data/btc-context/health',{signal:AbortSignal.timeout(20000)}),data=await response.json();if(!response.ok)throw Error(data.error||'Health evidence unavailable');
   const verified=data.workers.filter(w=>w.process==='Verified').length;
   $('health-summary').textContent=verified+'/'+data.workers.length+' saved identities verified';
   $('health-status').textContent='As of '+utc(data.asOf)+' UTC';
   rows('health-workers',data.workers.map(w=>[w.name,(w.wrapper?'Wrapper: ':'')+w.process,w.status+(w.intervalExpired?' · interval expired':''),utc(w.messageAt),utc(w.endsAt),w.reconnects??'Unavailable']),['Worker','Saved process','Data / status','Last message UTC','Interval end UTC','Reconnects']);
   const p=data.publication;$('health-publication').textContent='Spot: '+p.state+' · last recorded minute '+utc(p.minute)+' UTC · published '+utc(p.availableAt)+' UTC. Receipt metadata only; original record not verified here.';
   const c=data.coverage;$('health-coverage').textContent=c.day?'Development day '+c.day+' UTC · evidence as of '+utc(c.asOf)+' UTC · '+c.expectedMinutes+' expected mature minutes · '+Object.entries(c.counts).map(([name,n])=>name+': '+n).join(' · ')+' · '+c.gapGroups+' unusable-minute groups · '+c.disagreements+' saved disagreements ('+c.verifiedDisagreements+' with all receipt checks).'+(c.warnings.length?' '+c.warnings.join(' · '):''):c.state+' · no coverage assessment';
   rows('health-schedule',data.schedule.map(s=>[s.name,utc(s.from),utc(s.to),s.state+' · '+s.policy]),['Study','Start UTC','End UTC','State']);
   $('health-deadline').textContent=data.authorizationVerified?'Authorized public collection ends '+utc(data.collectionEnd)+' UTC · '+new Date(data.collectionEnd*1000).toLocaleString('en-GB',{timeZone:'Europe/Ljubljana'})+' Ljubljana. No trading or holdout-evaluation authorization.':'Collection authorization unavailable or invalid; no deadline inferred.';
   const a=data.audit;$('health-audit').textContent=a.state+' · saved process '+a.process+' · '+(a.samples??'Unavailable')+' samples · end '+utc(a.endsAt)+' UTC';
   const f=a.findings;$('health-findings').textContent=f?f.state+(f.receipt?' · '+f.receipt+' · '+f.samples+' samples · '+f.timingArtefacts+' polling timing artefacts · '+f.readFailures+' unreadable statuses · '+f.healthWarnings+' poll-end warnings · '+f.conclusion:''):'Findings unavailable';
   $('health-limits').replaceChildren();for(const text of data.limitations){const li=document.createElement('li');li.textContent=text;$('health-limits').append(li);}
   loaded=true;last=Date.now();
  }catch(error){$('health-status').textContent=error.message+(loaded?' · previous snapshot retained; check its as-of time':' · no health assessment');}
  finally{pending=false;$('health-refresh').disabled=false;view.setAttribute('aria-busy','false');}
 }
 view.addEventListener('toggle',()=>{if(view.open&&Date.now()-last>=60000)load();});
 $('health-refresh').onclick=load;
 $('health-inspect').onclick=()=>{const quality=$('context-quality');quality.open=true;quality.querySelector('summary').focus();quality.scrollIntoView({block:'start',behavior:'auto'});};
 setInterval(()=>{if(view.open&&!document.hidden&&Date.now()-last>=60000)load();},60000);
})();
