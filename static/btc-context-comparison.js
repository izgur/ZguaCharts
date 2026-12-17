(function(root){
 'use strict';
 function observations(entry){
  return entry.data.snapshot.panels.flatMap(panel=>panel.series.map(series=>{
   const point=series.data.find(p=>p.time===entry.data.selectedTime);
   return {key:JSON.stringify([panel.id,series.name]),panel,series,point};
  }));
 }
 function baseline(row,entry){
  if(row.panel.id==='cvd')return row.series.data.filter(p=>p.time<=entry.data.selectedTime).reduce((start,p)=>start===null||p.breakBefore?p.time:start,null);
  if(row.panel.id==='vwap'){
   if(row.series.name==='UTC session VWAP')return Math.floor(entry.data.selectedTime/86400)*86400;
   if(row.series.name==='Anchored VWAP')return entry.data.snapshot.anchor??null;
   return null;
  }
  return null;
 }
 function side(row,entry){
  if(!row)return {value:null,unit:null,interval:null,states:['Series unavailable']};
  const value=Number.isFinite(row.point?.value)?row.point.value:null;
  return {value,unit:row.panel.unit,interval:row.panel.interval,states:[value===null?'Unavailable':'Recorded',row.point?.partial?'Partial interval':null,row.point?.breakBefore?'Segment start':null,row.panel.stale?'Stale at capture':null].filter(Boolean)};
 }
 function compare(a,b){
  if(a.id===b.id)throw Error('Choose two different observations.');
  const left=observations(a),right=observations(b),keys=[...new Set([...left,...right].map(r=>r.key))];
  const rows=keys.map(key=>{
   const la=left.filter(r=>r.key===key),rb=right.filter(r=>r.key===key),l=la[0],r=rb[0],A=side(l,a),B=side(r,b),sample=l||r;
   let reason=null;
   if(la.length>1||rb.length>1)reason='Ambiguous series names';
   else if(A.value===null||B.value===null)reason='Exact observation unavailable';
   else if(a.data.snapshot.frame!==b.data.snapshot.frame||A.interval!==B.interval)reason='Different intervals';
   else if(A.unit!==B.unit)reason='Different units';
   else if(l.point.partial||r.point.partial)reason='Partial interval';
   else if(l.panel.stale||r.panel.stale)reason='Stale source at capture';
   else if(['cvd','vwap'].includes(sample.panel.id)){
    const lb=baseline(l,a),rr=baseline(r,b);if(lb===null||rr===null||lb!==rr)reason=sample.panel.id==='cvd'?'Different or unknown CVD segments':'Different or unknown VWAP baselines';
   }
   const delta=reason?null:B.value-A.value;
   if(delta!==null&&!Number.isFinite(delta))reason='Difference is not finite';
   return {panel:sample.panel.id,panelName:sample.panel.name,series:sample.series.name,a:A,b:B,delta:reason?null:delta,deltaUnit:A.unit?.includes('%')?'percentage points':A.unit,reason};
  });
  function info(entry){const s=entry.data.snapshot;return {id:entry.id,sha256:entry.sha256,note:entry.note,frame:s.frame,asOf:s.asOf,selectedTime:entry.data.selectedTime,warnings:[...s.warnings,...s.panels.flatMap(p=>(p.warnings||[]).map(w=>p.name+': '+w))],coverage:s.panels.map(p=>({panel:p.name,interval:p.interval,staleAtCapture:!!p.stale,observations:p.series.reduce((n,s)=>n+s.data.length,0),completeBuckets:p.completeBuckets??null,partialBuckets:p.partialBuckets??null}))};}
  return {version:1,displayOnly:true,symbol:'BTCUSDT',a:info(a),b:info(b),elapsedSeconds:Number.isFinite(a.data.selectedTime)&&Number.isFinite(b.data.selectedTime)?b.data.selectedTime-a.data.selectedTime:null,snapshotElapsedSeconds:b.data.snapshot.asOf-a.data.snapshot.asOf,rows,
   policy:'B minus A at exact selected timestamps only. No interpolation, nearest values, returns, causal inference or trading signals. Partial/stale, incompatible intervals/units and different CVD/VWAP baselines have no computed difference.'};
 }
 const api={compare};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BtcContextComparison=api;
})(typeof window==='undefined'?globalThis:window);
