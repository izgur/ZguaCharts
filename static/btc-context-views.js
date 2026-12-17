(function(root){
 'use strict';
 const FRAMES=['15m','1h','4h'],IDS=['price','oi','oi-change','pressure','liquidations','cvd','vwap','funding','basis'];
 function windowRange(raw){return raw&&Number.isFinite(raw.from)&&Number.isFinite(raw.to)&&raw.to>raw.from?{from:raw.from,to:raw.to}:null;}
 function normalise(raw,now=Date.now()/1000){
  const result={version:1,frames:{}};
  if(!raw||raw.version!==1||!raw.frames||typeof raw.frames!=='object')return result;
  for(const frame of FRAMES){
   if(!Object.hasOwn(raw.frames,frame))continue;const item=raw.frames[frame];
   if(!item||!Number.isFinite(item.savedAt)||item.savedAt<now-172800||item.savedAt>now+60)continue;
   const valid=value=>{const r=windowRange(value);return r&&r.from>=now-259200&&r.to<=now+60&&r.to-r.from<=172800?r:null;};
   const entry={savedAt:item.savedAt,panels:{},sync:valid(item.sync)};
   for(const id of IDS){const r=item.panels&&Object.hasOwn(item.panels,id)&&valid(item.panels[id]);if(r)entry.panels[id]=r;}
   result.frames[frame]=entry;
  }
  return result;
 }
 function clamp(raw,bounds){
  const r=windowRange(raw),b=windowRange(bounds);if(!r||!b||r.to<b.from||r.from>b.to)return null;
  const width=Math.min(r.to-r.from,b.to-b.from),from=Math.max(b.from,Math.min(r.from,b.to-width));return {from,to:from+width};
 }
 function timeAt(index,times){
  if(!times.length||!Number.isFinite(index))return null;
  const i=Math.max(0,Math.min(index,times.length-1)),low=Math.floor(i),high=Math.ceil(i);return times[low]+(times[high]-times[low])*(i-low);
 }
 function timeWindow(logical,times){
  if(!logical)return null;return windowRange({from:timeAt(logical.from,times),to:timeAt(logical.to,times)});
 }
 function logicalWindow(raw,times){
  if(times.length<2)return null;
  const r=clamp(raw,{from:times[0],to:times.at(-1)});if(!r)return null;
  const index=time=>{let low=0,high=times.length-1;while(low<high){const mid=Math.floor((low+high)/2);if(times[mid]<time)low=mid+1;else high=mid;}return low===0?0:low-1+(time-times[low-1])/(times[low]-times[low-1]);};
  return {from:index(r.from),to:index(r.to)};
 }
 const api={normalise,clamp,timeWindow,logicalWindow};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BtcContextViews=api;
})(typeof window!=='undefined'?window:globalThis);
