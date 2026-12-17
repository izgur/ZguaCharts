(function(root){
 'use strict';
 const periods=[['1d',1],['3d',3],['1w',7],['2w',14],['1m',null,1],['3m',null,3],['6m',null,6],['1y',null,12],['5y',null,60]];
 function calendarMonths(timestamp,count){const date=new Date(timestamp*1000),day=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()-count);const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();date.setUTCDate(Math.min(day,last));return Math.floor(date.getTime()/1000);}
 function calculate(data,unit='%',maxGap=172800){
  const rows=data.filter(p=>Number.isFinite(p.time)&&Number.isFinite(p.value)).sort((a,b)=>a.time-b.time);
  const last=rows.at(-1);
  return periods.map(([label,days,months])=>{
   if(!last)return {label,value:null,unit};
   const target=months?calendarMonths(last.time,months):last.time-days*86400;
   const baseline=rows.findLast(p=>p.time<=target);
   if(!baseline||target-baseline.time>maxGap||last.time-baseline.time<86400||unit==='%'&&baseline.value<=0)return {label,value:null,unit};
   const value=unit==='%'?(last.value/baseline.value-1)*100:last.value-baseline.value;
   return {label,value:Number.isFinite(value)?value:null,unit,from:baseline.time,to:last.time,baseline:baseline.value,last:last.value};
  });
 }
 function render(host,rows){
  host.replaceChildren();host.classList.add('performance-grid');
  for(const row of rows){const tile=document.createElement('div');tile.className='performance-tile '+(row.value===null?'unavailable':row.value>0?'is-positive':row.value<0?'is-negative':'is-neutral');
   const value=document.createElement('strong'),label=document.createElement('small');
   value.textContent=row.value===null?'—':(row.value>0?'+':'')+new Intl.NumberFormat(undefined,{maximumFractionDigits:row.unit==='pp'?6:2,notation:Math.abs(row.value)>9999?'compact':'standard'}).format(row.value)+(row.unit==='%'?'%':row.unit==='pp'?' pp':'');
   label.textContent=row.label.toUpperCase();tile.append(value,label);
   tile.title=row.value===null?'Not enough available daily history':new Date(row.from*1000).toLocaleDateString()+' → '+new Date(row.to*1000).toLocaleDateString()+' · '+row.baseline+' → '+row.last+' · '+(row.unit==='%'?'Percentage change':row.unit==='pp'?'Percentage-point change':'Point change');
   host.append(tile);
  }
 }
 const api={calculate,render};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MarketPerformance=api;
})(typeof window==='undefined'?globalThis:window);
