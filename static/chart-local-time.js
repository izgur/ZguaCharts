(function(root){
 'use strict';
 function dateFor(time){
  if(typeof time==='number')return new Date(time*1000);
  if(typeof time==='string'){const parts=time.split('-').map(Number);if(parts.length===3)return new Date(parts[0],parts[1]-1,parts[2]);}
  if(time&&typeof time==='object')return new Date(time.year,time.month-1,time.day);
  return new Date(NaN);
 }
 function format(time,options,zone){const date=dateFor(time);if(!Number.isFinite(date.getTime()))return '';return new Intl.DateTimeFormat(undefined,{...options,...(zone?{timeZone:zone}:{})}).format(date);}
 function tick(time,type,zone){
  const types=root.LightweightCharts?.TickMarkType||{Year:0,Month:1,DayOfMonth:2,Time:3,TimeWithSeconds:4};
  const options=type===types.Year?{year:'numeric'}:type===types.Month?{month:'short'}:type===types.DayOfMonth?{day:'numeric'}:{hour:'2-digit',minute:'2-digit',hourCycle:'h23',...(type===types.TimeWithSeconds?{second:'2-digit'}:{})};
  return format(time,options,zone);
 }
 function crosshair(time,zone){return format(time,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'},zone);}
 function options(){return {localization:{timeFormatter:time=>crosshair(time)},timeScale:{tickMarkFormatter:(time,type)=>tick(time,type)}};}
 const api={dateFor,tick,crosshair,options};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ChartLocalTime=api;
})(typeof window==='undefined'?globalThis:window);
