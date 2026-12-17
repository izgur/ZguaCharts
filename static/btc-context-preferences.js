(function(root){
 'use strict';
 const IDS=['price','vwap','oi','oi-change','pressure','cvd','liquidations','funding','basis','positioning','events'];
 const STEPS={'15m':900,'1h':3600,'4h':14400};
 function normalise(raw,now=Date.now()/1000){
  const p=raw&&typeof raw==='object'&&raw.version===1?raw:{};
  return {version:1,frame:Object.hasOwn(STEPS,p.frame)?p.frame:'1h',sync:p.sync===true,
   anchor:Number.isInteger(p.anchor)&&p.anchor%60===0&&p.anchor>=now-172800&&p.anchor<=now-135?p.anchor:null,
   hidden:Array.isArray(p.hidden)?[...new Set(p.hidden.filter(id=>IDS.includes(id)))]:[]};
 }
 function coverage(panel,now){
  const series=panel.series||[],points=series.flatMap(s=>s.data),latest=points.length?Math.max(...points.map(p=>p.time)):null;
  let state=panel.stale?'Stale':!points.length?(panel.id==='liquidations'?'Collecting':'Unavailable'):'Current';
  if(state==='Current'){
   const step=STEPS[panel.interval];
   if(panel.id==='vwap'&&(!series[0]?.data.length||series[0].data.at(-1).time<Math.floor((now-75)/step)*step))state='Limited';
   else if(points.some(p=>p.partial)||step&&series.some(s=>s.data.some((p,i)=>i>0&&p.time-s.data[i-1].time>step)||s.data.length&&s.data.at(-1).time<Math.floor((now-75)/step)*step-step))state='Partial';
  }
  return {state,latest,updated:Number.isFinite(panel.updated)?panel.updated:null};
 }
 const api={normalise,coverage,IDS};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BtcContextPreferences=api;
})(typeof window!=='undefined'?window:globalThis);
