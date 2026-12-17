(function(root){
 'use strict';
 const DB_NAME='zgua-btc-observations-v1',MAX_ENTRY=2*1024*1024,MAX_TOTAL=20*1024*1024,MAX_COUNT=50,MAX_NOTE=2000;
 const BACKUP_FORMAT='zgua-btc-observation-backup',MAX_BACKUP=45*1024*1024;
 const panels=['price','oi','oi-change','pressure','liquidations','cvd','vwap','funding','basis'];
 const bytes=text=>new TextEncoder().encode(text).length;
 const seconds=v=>Number.isFinite(v)&&Math.abs(v)<=8640000000000;
 const text=(v,max)=>typeof v==='string'&&v.length<=max;
 const colour=v=>v===undefined||typeof v==='string'&&/^#(?:[a-f\d]{3}|[a-f\d]{4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(v);
 function parseJson(raw){
  // Bound nesting before JSON.parse allocates an untrusted object tree.
  let depth=0,quoted=false,escaped=false;
  for(let i=0;i<raw.length;i++){const c=raw[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;}else if(c==='"')quoted=true;else if(c==='{'||c==='['){if(++depth>32)throw Error('JSON nesting exceeds the safety limit.');}else if(c==='}'||c===']')depth--;}
  return JSON.parse(raw);
 }
 function safeTree(value,depth=0){if(depth>30)throw Error('Snapshot nesting exceeds the safety limit.');if(value&&typeof value==='object')for(const key of Object.keys(value)){if(['__proto__','prototype','constructor'].includes(key))throw Error('Unsafe snapshot property.');safeTree(value[key],depth+1);}}
 function note(value){if(typeof value!=='string'||value.length>MAX_NOTE)throw Error('Notes are limited to 2,000 characters.');return value;}
 function validate(data){
  safeTree(data);
  const s=data?.snapshot;
  if(data?.version!==1||data.displayOnly!==true||!s||s.symbol!=='BTCUSDT'||s.source!=='Bybit'||s.displayOnly!==true||!['15m','1h','4h'].includes(s.frame)||!seconds(s.asOf)||!Array.isArray(s.panels)||s.panels.length!==9||new Set(s.panels.map(p=>p?.id)).size!==9||!Array.isArray(s.warnings)||s.warnings.length>128||!s.warnings.every(w=>text(w,2000))||!Array.isArray(s.events)||s.events.length>2000||!Array.isArray(s.positioning)||s.positioning.length>2000||!(data.selectedTime===null||seconds(data.selectedTime))||!Array.isArray(data.hiddenPanels)||data.hiddenPanels.length>32||!data.hiddenPanels.every(id=>[...panels,'events','positioning'].includes(id)))throw Error('Saved snapshot is invalid; no new data was loaded.');
  if(s.anchor!=null&&(!seconds(s.anchor)||s.anchor%60))throw Error('Saved VWAP anchor is invalid.');
  if(!s.events.every(e=>e&&text(e.kind,300)&&text(e.unit,120)&&seconds(e.time)&&Number.isFinite(e.value))||!s.positioning.every(p=>p&&text(p.label,300)&&seconds(p.time)&&Number.isFinite(p.priceChange)&&Number.isFinite(p.oiChange)))throw Error('Saved context rows are invalid.');
  let count=0,segments=0;
  for(const p of s.panels){
   if(!p||!panels.includes(p.id)||!text(p.name,300)||!text(p.unit,120)||!['15m','1h','4h','event'].includes(p.interval)||p.updated!=null&&!seconds(p.updated)||p.stale!==undefined&&typeof p.stale!=='boolean'||!Array.isArray(p.series)||!p.series.length||p.series.length>8||p.warnings!==undefined&&(!Array.isArray(p.warnings)||p.warnings.length>128||!p.warnings.every(w=>text(w,2000)))||['reportedEvents','completeBuckets','partialBuckets'].some(k=>p[k]!==undefined&&(!Number.isSafeInteger(p[k])||p[k]<0)))throw Error('Saved panel is invalid.');
   let panelSegments=0;
   for(const series of p.series){
    if(!series||!text(series.name,300)||!colour(series.color)||!Array.isArray(series.data)||!series.data.every((v,i)=>v&&seconds(v.time)&&v.time<=s.asOf&&v.time>=s.asOf-259200&&Number.isFinite(v.value)&&Math.abs(v.value)<=Number.MAX_SAFE_INTEGER&&colour(v.color)&&(v.partial===undefined||typeof v.partial==='boolean')&&(v.breakBefore===undefined||typeof v.breakBefore==='boolean')&&(!i||v.time>series.data[i-1].time)))throw Error('Saved observations are invalid.');
    count+=series.data.length;panelSegments+=1+series.data.filter((v,i)=>i&&v.breakBefore).length;
   }
   segments+=panelSegments;if(panelSegments>256||segments>512)throw Error('Saved snapshot exceeds the chart segment safety limit.');
  }
  if(count>30000)throw Error('Saved snapshot contains too many observations.');
  return data;
 }
 function recordShape(entry,maxEntry=MAX_ENTRY){
  if(!entry||!text(entry.id,36)||!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(entry.id)||!Number.isFinite(entry.savedAt)||entry.savedAt<0||entry.savedAt>8640000000000000||!Number.isFinite(entry.updatedAt)||entry.updatedAt<0||entry.updatedAt>8640000000000000||!text(entry.note,MAX_NOTE)||!['15m','1h','4h'].includes(entry.frame)||!seconds(entry.asOf)||!(entry.selectedTime===null||seconds(entry.selectedTime))||typeof entry.snapshotJson!=='string'||entry.snapshotJson.length>maxEntry||!Number.isInteger(entry.bytes)||entry.bytes<1||entry.bytes>maxEntry||entry.bytes!==bytes(entry.snapshotJson)||typeof entry.sha256!=='string'||!/^[a-f\d]{64}$/.test(entry.sha256))throw Error('Observation metadata or size is invalid.');
  const {id,savedAt,updatedAt,note,frame,asOf,selectedTime,bytes:size,snapshotJson,sha256}=entry;
  return {id,savedAt,updatedAt,note,frame,asOf,selectedTime,bytes:size,snapshotJson,sha256};
 }
 const metadata=({snapshotJson,sha256,...summary})=>summary;
 const revision=rows=>JSON.stringify(rows.slice().sort((a,b)=>a.id.localeCompare(b.id)).map(e=>recordShape(e)));
 function classifyImport(incoming,current,limits={}){
  const byId=new Map(current.map(e=>[e.id,e])),content=new Set(current.map(e=>e.sha256+'\n'+e.note)),additions=[],items=[];let duplicates=0,conflicts=0;
  for(const e of incoming){const same=byId.get(e.id);let state;
   if(same){if(JSON.stringify(recordShape(same))===JSON.stringify(recordShape(e))){duplicates++;state='Duplicate · skipped';}else{conflicts++;state='Conflicting ID · existing entry kept';}}
   else if(content.has(e.sha256+'\n'+e.note)){duplicates++;state='Duplicate content · skipped';}
   else{additions.push(e);byId.set(e.id,e);content.add(e.sha256+'\n'+e.note);state='New observation';}
   items.push({id:e.id,note:e.note,frame:e.frame,asOf:e.asOf,state});
  }
  const countAfter=current.length+additions.length,bytesAfter=[...current,...additions].reduce((n,e)=>n+e.bytes,0),fits=countAfter<=(limits.maxCount??MAX_COUNT)&&bytesAfter<=(limits.maxTotal??MAX_TOTAL);
  return {additions,items,duplicates,conflicts,countAfter,bytesAfter,fits};
 }
 function search(entries,query){const words=String(query).toLowerCase().trim().split(/\s+/).filter(Boolean);return entries.filter(e=>words.every(word=>(e.note+' '+e.frame+' '+new Date(e.asOf*1000).toISOString()+' '+new Date(e.savedAt).toISOString()).toLowerCase().includes(word)));}
 function createStore(idb,crypto,options={}){
  let connection,pendingImport;
  const maxCount=options.maxCount??MAX_COUNT,maxTotal=options.maxTotal??MAX_TOTAL,maxEntry=options.maxEntry??MAX_ENTRY;
  const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('Local journal storage is unavailable.'));});
  function db(){
   if(!idb||!crypto?.subtle||!crypto.randomUUID)return Promise.reject(Error('Local journal storage or integrity checking is unavailable.'));
   if(!connection)connection=new Promise((resolve,reject)=>{
    let open;try{open=idb.open(options.dbName||DB_NAME,1);}catch{reject(Error('Local journal storage is unavailable.'));return;}let blocked=false;
    open.onupgradeneeded=()=>{open.result.createObjectStore('entries',{keyPath:'id'});open.result.createObjectStore('summaries',{keyPath:'id'});};
    open.onerror=()=>{connection=null;reject(Error('Local journal storage is unavailable.'));};
    open.onblocked=()=>{blocked=true;connection=null;reject(Error('Close other journal tabs and retry.'));};
    open.onsuccess=()=>{if(blocked){open.result.close();return;}open.result.onversionchange=()=>{open.result.close();connection=null;};resolve(open.result);};
   });
   return connection.catch(error=>{connection=null;throw error;});
  }
  async function hash(text){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(v=>v.toString(16).padStart(2,'0')).join('');}
  async function verifyRecord(raw){
   if(typeof raw?.snapshotJson!=='string'||bytes(raw.snapshotJson)>maxEntry||await hash(raw.snapshotJson)!==raw.sha256)throw Error('Saved snapshot integrity check failed; no new data was loaded.');
   const entry=recordShape(raw,maxEntry);
   const data=validate(parseJson(entry.snapshotJson));
   if(entry.asOf!==data.snapshot.asOf||entry.frame!==data.snapshot.frame||entry.selectedTime!==data.selectedTime)throw Error('Saved snapshot metadata check failed; no new data was loaded.');
   return {...entry,data};
  }
  function transaction(database,action){return new Promise((resolve,reject)=>{const tx=database.transaction(['entries','summaries'],'readwrite');let result,error;tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(error||Error('Journal change could not be saved; existing entries were retained.'));tx.onerror=()=>{};try{action(tx,value=>{result=value;},reason=>{error=reason;tx.abort();});}catch(reason){error=reason;tx.abort();}});}
  async function list(){const database=await db();const rows=await request(database.transaction('summaries').objectStore('summaries').getAll());if(rows.length>MAX_COUNT)throw Error('Journal index exceeds its safety limit.');return rows.sort((a,b)=>b.savedAt-a.savedAt);}
  async function add(data,text){
   note(text);validate(data);const snapshotJson=JSON.stringify(data),size=bytes(snapshotJson);
   if(size>maxEntry)throw Error('Snapshot exceeds the 2 MiB entry limit.');
   const sha256=await hash(snapshotJson),id=crypto.randomUUID(),savedAt=Date.now();
   const summary={id,savedAt,updatedAt:savedAt,note:text,frame:data.snapshot.frame,asOf:data.snapshot.asOf,selectedTime:data.selectedTime,bytes:size};
   const database=await db();return transaction(database,(tx,done,fail)=>{const store=tx.objectStore('summaries'),read=store.getAll();read.onsuccess=()=>{
    if(read.result.length>=maxCount||read.result.reduce((n,e)=>n+e.bytes,0)+size>maxTotal){fail(Error('Local journal is full. Export or delete entries before saving another.'));return;}
    tx.objectStore('entries').add({...summary,snapshotJson,sha256});store.add(summary);done(summary);
   };});
  }
  async function get(id){
   const database=await db(),entry=await request(database.transaction('entries').objectStore('entries').get(id));
   if(!entry)throw Error('Observation no longer exists.');
   return verifyRecord(entry);
  }
  async function edit(id,text){note(text);const database=await db();return transaction(database,(tx,done,fail)=>{const store=tx.objectStore('entries'),read=store.get(id);read.onsuccess=()=>{const entry=read.result;if(!entry){fail(Error('Observation no longer exists.'));return;}entry.note=text;entry.updatedAt=Date.now();store.put(entry);const {snapshotJson,sha256,...summary}=entry;tx.objectStore('summaries').put(summary);done(summary);};});}
  async function remove(id){const database=await db();return transaction(database,(tx,done)=>{tx.objectStore('entries').delete(id);tx.objectStore('summaries').delete(id);done();});}
  function readPair(tx,done,fail){
   let records,summaries;
   function finish(){if(!records||!summaries)return;try{
    if(records.length>MAX_COUNT||records.length!==summaries.length)throw Error('Journal index is inconsistent; existing data was retained.');
    const index=new Map(summaries.map(e=>[e.id,e]));
    for(const e of records)if(JSON.stringify(metadata(recordShape(e,maxEntry)))!==JSON.stringify(index.get(e.id)))throw Error('Journal index is inconsistent; existing data was retained.');
    done(records);
   }catch(error){fail(error);}}
   const a=tx.objectStore('entries').getAll(undefined,MAX_COUNT+1),b=tx.objectStore('summaries').getAll(undefined,MAX_COUNT+1);
   a.onsuccess=()=>{records=a.result;finish();};b.onsuccess=()=>{summaries=b.result;finish();};
  }
  async function records(){const database=await db();return new Promise((resolve,reject)=>{const tx=database.transaction(['entries','summaries']);let result,error;tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(error||Error('Journal could not be read.'));tx.onerror=()=>{};readPair(tx,rows=>{result=rows;},reason=>{error=reason;tx.abort();});});}
  async function verifiedRecords(raw){const result=[];for(const e of raw){const {data,...entry}=await verifyRecord(e);result.push(entry);}return result;}
  async function backup(){
   const entries=await verifiedRecords(await records());
   if(entries.reduce((n,e)=>n+e.bytes,0)>MAX_TOTAL)throw Error('Journal exceeds the backup safety limit; existing observations were retained.');
   return {format:BACKUP_FORMAT,version:1,symbol:'BTCUSDT',displayOnly:true,exportedAt:new Date().toISOString(),entries,entriesHash:await hash(JSON.stringify(entries)),integrityScope:'Unsigned checksums detect changed bytes, not authorship or original-feed completeness.'};
  }
  async function previewBackup(raw){
   pendingImport=null;
   if(typeof raw!=='string'||raw.length>MAX_BACKUP||bytes(raw)>MAX_BACKUP)throw Error('Backup exceeds the 45 MiB file limit.');
   let file;try{file=parseJson(raw);}catch{throw Error('Backup is invalid JSON or exceeds the nesting safety limit.');}
   let entries,source;
   if(file?.format===BACKUP_FORMAT){
    if(file.version!==1)throw Error('Unsupported journal backup version.');
    if(file.symbol!=='BTCUSDT'||file.displayOnly!==true)throw Error('Only display-only BTCUSDT journal backups are supported.');
    if(!Array.isArray(file.entries)||file.entries.length>MAX_COUNT)throw Error('Backup must contain at most 50 observations.');
    if(await hash(JSON.stringify(file.entries))!==file.entriesHash)throw Error('Backup checksum mismatch; nothing was imported.');entries=file.entries;source='Full journal backup';
   }else if(file?.version===1&&file.observation&&file.captured){entries=[{...file.observation,snapshotJson:JSON.stringify(file.captured)}];source='Individual observation export · snapshot checksum only';}
   else throw Error('Choose a journal backup or individual saved-observation export.');
   const incoming=await verifiedRecords(entries);
   if(incoming.reduce((n,e)=>n+e.bytes,0)>MAX_TOTAL)throw Error('Backup snapshot total exceeds 20 MiB.');
   const current=await verifiedRecords(await records()),plan=classifyImport(incoming,current,{maxCount,maxTotal}),token=crypto.randomUUID();
   pendingImport={token,baseline:revision(current),additions:plan.additions,fits:plan.fits};
   return {token,source,items:plan.items,added:plan.additions.length,duplicates:plan.duplicates,conflicts:plan.conflicts,countAfter:plan.countAfter,bytesAfter:plan.bytesAfter,canImport:plan.fits&&plan.additions.length>0,message:!plan.fits?'Journal capacity would be exceeded; nothing can be imported.':!plan.additions.length?'No new observations to import.':'Ready for confirmation. Existing observations will not be overwritten.'};
  }
  async function restoreBackup(token){
   const pending=pendingImport;pendingImport=null;
   if(!pending||pending.token!==token||!pending.fits||!pending.additions.length)throw Error('Preview the backup again before importing.');
   const database=await db();return transaction(database,(tx,done,fail)=>{readPair(tx,current=>{
    try{
     if(revision(current)!==pending.baseline)throw Error('Journal changed since preview. Preview the backup again; nothing was imported.');
     for(const e of pending.additions){tx.objectStore('entries').add(e);tx.objectStore('summaries').add(metadata(e));}
     done({added:pending.additions.length});
    }catch(error){fail(error);}
   },fail);});
  }
  return {list,add,get,edit,remove,backup,previewBackup,restoreBackup,cancelImport:()=>{pendingImport=null;}};
 }
 const api={createStore,validate,search,bytes,parseJson,recordShape,classifyImport,MAX_NOTE,MAX_COUNT,MAX_TOTAL,MAX_ENTRY,MAX_BACKUP,BACKUP_FORMAT,DB_NAME};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BtcContextJournal=api;
})(typeof window==='undefined'?globalThis:window);
