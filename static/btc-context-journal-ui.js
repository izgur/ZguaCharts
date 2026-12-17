(function(){
 'use strict';
 window.mountBtcContextJournal=function(callbacks){
  const $=id=>document.getElementById(id),J=window.BtcContextJournal;
  let storage;try{storage=window.indexedDB;}catch{}
  const store=J.createStore(storage,window.crypto);
  let entries=[],working=false,loaded=false,comparison=null,comparisonSources=null,importPreview=null;
  const utc=t=>new Date(t).toISOString().replace('T',' ').replace('.000Z',' UTC');
  function status(text){$('journal-status').textContent=text;}
  function update(){
   $('journal-save').disabled=working||!callbacks.canSave();
   $('journal-note').disabled=working;
   for(const b of $('journal-entries').querySelectorAll('button'))b.disabled=working||callbacks.busy();
   const a=$('comparison-a').value,b=$('comparison-b').value;
   $('comparison-run').disabled=working||!a||!b||a===b;$('comparison-swap').disabled=working||!a||!b||a===b;$('comparison-export').disabled=working||!comparison;
   $('comparison-a').disabled=working;$('comparison-b').disabled=working;
   for(const id of ['journal-backup-export','journal-backup-import','journal-import-cancel','journal-backup-file'])$(id).disabled=working;
   $('journal-import-confirm').disabled=working||!importPreview?.canImport;
  }
  function icon(name,label,action){const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.innerHTML='<i data-lucide="'+name+'"></i>';b.onclick=action;return b;}
  async function action(fn,readOnly=false){if(working||(!readOnly&&callbacks.busy()))return;working=true;update();try{await fn();}catch(error){status(error.message||'Local journal unavailable.');}finally{working=false;update();}}
  function download(entry){
   const {snapshotJson,data,...metadata}=entry,blob=new Blob([JSON.stringify({version:1,observation:metadata,captured:data},null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;link.download='BTCUSDT-observation-'+entry.id+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function clearComparison(message='Select two different observations.'){
   comparison=null;comparisonSources=null;$('comparison-result').hidden=true;$('comparison-values').replaceChildren();$('comparison-sides').replaceChildren();$('comparison-status').textContent=message;update();
  }
  function comparisonChoices(){
   for(const id of ['comparison-a','comparison-b']){const select=$(id),previous=select.value;select.replaceChildren(new Option('Select observation',''));for(const entry of entries)select.add(new Option(entry.frame+' · '+utc(entry.asOf*1000)+' · '+(entry.note||'No note').slice(0,70),entry.id));if(entries.some(e=>e.id===previous))select.value=previous;}
   clearComparison();
  }
  const format=(value,unit)=>Number.isFinite(value)?new Intl.NumberFormat(undefined,{maximumFractionDigits:6}).format(value)+' '+unit:'Unavailable';
  function drawComparison(){
   $('comparison-result').hidden=false;$('comparison-status').textContent='Saved observations · current snapshot refresh paused';
   const elapsed=seconds=>seconds===null?'Unavailable':(seconds<0?'-':'+')+Math.abs(seconds/3600).toFixed(2)+' h ('+seconds+' s)';
   $('comparison-elapsed').textContent='Selected-time B - A: '+elapsed(comparison.elapsedSeconds)+' · Snapshot-time B - A: '+elapsed(comparison.snapshotElapsedSeconds);
   const sides=$('comparison-sides');sides.replaceChildren();
   for(const [letter,entry]of [['A',comparison.a],['B',comparison.b]]){
    const section=document.createElement('section'),heading=document.createElement('h3');heading.textContent=letter+' · '+entry.frame;section.append(heading);
    for(const text of ['Selected: '+(entry.selectedTime===null?'Unavailable':utc(entry.selectedTime*1000)),'Snapshot: '+utc(entry.asOf*1000)]){const p=document.createElement('p');p.textContent=text;section.append(p);}
    const note=document.createElement('p');note.className='comparison-note';note.textContent=entry.note||'No note';section.append(note);
    const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Coverage & warnings · '+entry.warnings.length;details.append(summary);
    const list=document.createElement('ul');for(const text of [...entry.warnings,...entry.coverage.map(p=>p.panel+' · '+p.interval+' · '+p.observations+' observations'+(p.staleAtCapture?' · stale at capture':'')+(p.completeBuckets===null?'':' · '+p.completeBuckets+' complete / '+p.partialBuckets+' partial buckets'))]){const li=document.createElement('li');li.textContent=text;list.append(li);}details.append(list);section.append(details);sides.append(section);
   }
   const body=$('comparison-values');body.replaceChildren();
   for(const row of comparison.rows){const tr=document.createElement('tr');tr.dataset.panel=row.panel;
    for(const text of [row.panelName+' / '+row.series,
     format(row.a.value,row.a.unit)+' · '+(row.a.interval||'Unavailable')+' · '+row.a.states.join(' · '),
     format(row.b.value,row.b.unit)+' · '+(row.b.interval||'Unavailable')+' · '+row.b.states.join(' · '),
     format(row.delta,row.deltaUnit),row.reason||'Recorded-value difference']){const td=document.createElement('td');td.textContent=text;tr.append(td);}body.append(tr);
   }
  }
  async function runComparison(){
   clearComparison('Loading saved observations...');
   try{const a=await store.get($('comparison-a').value),b=await store.get($('comparison-b').value);comparison=window.BtcContextComparison.compare(a,b);comparisonSources={a:a.data,b:b.data};drawComparison();}
   catch(error){clearComparison('Comparison unavailable. '+error.message);}
  }
  for(const id of ['comparison-a','comparison-b'])$(id).onchange=()=>clearComparison();
  $('comparison-run').onclick=()=>action(runComparison,true);
  $('comparison-swap').onclick=()=>action(async()=>{const a=$('comparison-a').value;$('comparison-a').value=$('comparison-b').value;$('comparison-b').value=a;await runComparison();},true);
  $('comparison-export').onclick=()=>{
   if(!comparison||working)return;
   try{const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),comparison,captured:comparisonSources},null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='BTCUSDT-observation-comparison.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);$('comparison-status').textContent='Comparison export prepared · current snapshot refresh paused';}
   catch{$('comparison-status').textContent='Comparison export unavailable · current snapshot refresh paused';}
  };
  function comparisonPause(){callbacks.comparisonActive($('context-journal').open&&$('journal-comparison').open);}
  $('journal-comparison').addEventListener('toggle',comparisonPause);
  function clearImport(){store.cancelImport();importPreview=null;$('journal-import-preview').hidden=true;$('journal-import-entries').replaceChildren();update();}
  function drawImport(name){
   $('journal-import-preview').hidden=false;$('journal-import-file').textContent=name+' · '+importPreview.source;
   $('journal-import-counts').textContent=importPreview.added+' new · '+importPreview.duplicates+' duplicates skipped · '+importPreview.conflicts+' conflicts kept existing · after import '+importPreview.countAfter+' / 50 observations, '+(importPreview.bytesAfter/1048576).toFixed(2)+' / 20 MiB';
   $('journal-import-status').textContent=importPreview.message;const host=$('journal-import-entries');host.replaceChildren();
   for(const entry of importPreview.items){const tr=document.createElement('tr');for(const text of [utc(entry.asOf*1000)+' · '+entry.frame,entry.note||'No note',entry.state]){const td=document.createElement('td');td.textContent=text;tr.append(td);}host.append(tr);}
   if(!importPreview.items.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=3;td.textContent='Empty backup';tr.append(td);host.append(tr);}
   $('journal-import-confirm').querySelector('span').textContent='Import '+importPreview.added+' observations';$('journal-import-preview').focus({preventScroll:true});
  }
  $('journal-backup-export').onclick=()=>action(async()=>{
   status('Checking journal backup...');const backup=await store.backup(),blob=new Blob([JSON.stringify(backup,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;link.download='BTCUSDT-journal-backup-'+backup.exportedAt.replace(/[:.]/g,'-')+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Full journal backup prepared · '+backup.entries.length+' observations.');
  },true);
  $('journal-backup-import').onclick=()=>{if(!working)$('journal-backup-file').click();};
  $('journal-backup-file').onchange=()=>{
   const file=$('journal-backup-file').files[0];$('journal-backup-file').value='';if(!file)return;
   action(async()=>{clearImport();if(file.size>J.MAX_BACKUP)throw Error('Backup exceeds the 45 MiB file limit.');status('Checking backup file...');importPreview=await store.previewBackup(await file.text());drawImport(file.name);status('Import preview ready. No journal changes made.');},true);
  };
  $('journal-import-cancel').onclick=()=>{if(working)return;clearImport();status('Import canceled. Journal unchanged.');$('journal-backup-import').focus();};
  $('journal-import-confirm').onclick=()=>action(async()=>{
   if(!importPreview?.canImport)return;const preview=importPreview;
   try{const result=await store.restoreBackup(preview.token);clearImport();await reload();status('Imported '+result.added+' observations · '+preview.duplicates+' duplicates skipped · '+preview.conflicts+' conflicts kept existing.');}
   catch(error){clearImport();throw error;}
  },true);
  async function reload(){entries=await store.list();loaded=true;clearImport();render();comparisonChoices();}
  function render(){
   const host=$('journal-entries'),rows=J.search(entries,$('journal-search').value);host.replaceChildren();$('journal-count').textContent=entries.length+' / '+J.MAX_COUNT;
   $('journal-usage').textContent=(entries.reduce((n,e)=>n+e.bytes,0)/1048576).toFixed(2)+' / 20 MiB';
   for(const entry of rows){
    const li=document.createElement('li');li.dataset.observation=entry.id;
    const header=document.createElement('header'),label=document.createElement('strong');label.textContent=entry.frame+' · '+utc(entry.asOf*1000);header.append(label);
    const controls=document.createElement('div');controls.className='journal-actions';
    controls.append(icon('folder-open','Open saved observation',()=>action(async()=>{const saved=await store.get(entry.id);callbacks.open(saved);status('Opened saved observation · '+utc(saved.asOf*1000));})),
     icon('download','Export saved observation',()=>action(async()=>{download(await store.get(entry.id));status('Observation export prepared.');})),
     icon('pencil','Edit observation note',()=>{editor.hidden=false;input.focus();}),
     icon('trash-2','Delete observation',()=>{confirmation.hidden=false;confirmation.querySelector('button').focus();}));
    header.append(controls);li.append(header);
    const meta=document.createElement('p');meta.className='journal-metadata';meta.textContent='Saved '+utc(entry.savedAt)+(entry.selectedTime===null?'':' · Selected '+utc(entry.selectedTime*1000));li.append(meta);
    const text=document.createElement('p');text.className='journal-note-text';text.textContent=entry.note||'No note';li.append(text);
    const editor=document.createElement('div');editor.className='journal-editor';editor.hidden=true;
    const input=document.createElement('textarea');input.maxLength=J.MAX_NOTE;input.rows=3;input.value=entry.note;input.setAttribute('aria-label','Edit observation note');editor.append(input);
    editor.append(icon('check','Save note changes',()=>action(async()=>{await store.edit(entry.id,input.value);await reload();status('Note updated.');})),icon('x','Cancel note changes',()=>{editor.hidden=true;input.value=entry.note;controls.querySelector('[aria-label="Edit observation note"]').focus();}));li.append(editor);
    const confirmation=document.createElement('div');confirmation.className='journal-confirm';confirmation.hidden=true;const prompt=document.createElement('span');prompt.textContent='Delete observation?';confirmation.append(prompt,
     icon('trash-2','Confirm delete observation',()=>action(async()=>{await store.remove(entry.id);await reload();status('Observation deleted.');$('journal-search').focus();})),
     icon('x','Cancel deletion',()=>{confirmation.hidden=true;controls.querySelector('[aria-label="Delete observation"]').focus();}));li.append(confirmation);host.append(li);
   }
   if(!rows.length){const li=document.createElement('li');li.textContent=entries.length?'No matching observations':'No saved observations';host.append(li);}
   window.lucide?.createIcons();update();
  }
  $('journal-save').onclick=()=>action(async()=>{const captured=callbacks.capture();if(!captured)throw Error('Pin a snapshot before saving.');await store.add(captured,$('journal-note').value);$('journal-note').value='';await reload();status('Observation saved in this browser.');});
  $('journal-search').oninput=()=>render();
  $('journal-refresh').onclick=()=>action(async()=>{await reload();status('Local observations loaded.');},true);
  $('context-journal').addEventListener('toggle',()=>{comparisonPause();if($('context-journal').open&&!loaded)action(async()=>{await reload();status('Local observations loaded.');},true);});
  return {update};
 };
})();
