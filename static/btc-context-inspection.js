(function(root){
 'use strict';
 function times(snapshot){return [...new Set((snapshot?.panels||[]).flatMap(p=>p.series.flatMap(s=>s.data.map(v=>v.time))))].sort((a,b)=>a-b);}
 function inspect(snapshot,time){
  if(!Number.isFinite(time))return [];
  return snapshot.panels.flatMap(panel=>panel.series.map(series=>{
   const point=series.data.find(p=>p.time===time);
   return {panel:panel.id,panelName:panel.name,series:series.name,interval:panel.interval,unit:panel.unit,time,
    value:point&&Number.isFinite(point.value)?point.value:null,partial:point?.partial===true,
    segmentStart:point?.breakBefore===true,sourceStale:panel.stale===true,sourceUpdated:panel.updated??null};
  }));
 }
 function exported(snapshot,time,pinned,hidden,at){
  return {version:1,displayOnly:true,exportedAt:new Date(at).toISOString(),timestampPolicy:'Exact recorded timestamps only; no interpolation or nearest-value substitution.',
   receiptScope:'Displayed response only; not verification of original feed receipts or completeness.',
   pinned,selectedTime:Number.isFinite(time)?time:null,hiddenPanels:[...hidden],inspection:inspect(snapshot,time),snapshot};
 }
 const api={times,inspect,exported};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BtcContextInspection=api;
})(typeof window==='undefined'?globalThis:window);
