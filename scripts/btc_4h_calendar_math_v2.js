'use strict';
const assert=require('node:assert/strict'),A=require('./btc_4h_calendar_executor_v2');
const DAY=86400,BAR=14400,WEEK=7*DAY;
// Balanced fixed order; all seven are mandatory. Never select a start day by return.
const SPECS=Object.freeze([{day:6,name:'Sat'},{day:1,name:'Mon'},{day:0,name:'Sun'},{day:2,name:'Tue'},{day:3,name:'Wed'},{day:4,name:'Thu'},{day:5,name:'Fri'}].map(s=>Object.freeze({...s,id:'Btc4hCalendar'+s.name+'48hV2'})));
function spec(id){const s=SPECS.find(s=>s.id===id);assert(s,'Unregistered calendar profile');return s;}
function anchors(from,to){assert(Number.isInteger(from)&&Number.isInteger(to)&&from%DAY===0&&to%DAY===0&&from<to);const out=[];for(let t=from;t+8*DAY+BAR<to-300;t+=DAY)if(new Date(t*1000).getUTCDay()===1)out.push(t);return out;}
function schedule(from,to,s,delay){assert.deepEqual(spec(s.id),s);assert([0,1].includes(delay));const out=[];for(const monday of anchors(from,to)){const entry=monday+((s.day+6)%7)*DAY,exit=entry+2*DAY;out.push({time:entry+delay*BAR,decisionTime:entry,signalTime:entry-BAR,target:.05},{time:exit,decisionTime:exit,signalTime:exit-BAR,target:0});}assert(out.every((d,i)=>!i||d.time>out[i-1].time));return out;}
function feasibility(from,to){const a=anchors(from,to);return SPECS.map(s=>({id:s.id,completeScheduledEpisodes:a.length,eligible:a.length>=100,minimumCompletedEpisodes:100,firstCommonMonday:a[0]??null,lastCommonMonday:a.at(-1)??null,note:'Common complete Monday-anchored weeks for every profile; orders and overlapping profiles are not independent samples.'}));}
function simulate(input,s,scenario){return A.execute(input,schedule(input.from,input.to,s,scenario.delay),scenario);}
function ensemble(cells){assert.equal(cells.length,6,'Exactly the other six calendar profiles required');const rows=cells[0].metrics.pnl;return rows.map((r,i)=>{assert(cells.every(c=>c.metrics.pnl.length===rows.length&&c.metrics.pnl[i].time===r.time),'Unaligned control clocks');return {time:r.time,net:cells.reduce((n,c)=>n+c.metrics.pnl[i].net,0)/6};});}
function capacity(used){assert(Number.isInteger(used)&&used>=0&&used<=64,'Shared budget invalid');return Math.max(0,Math.min(3,Math.floor((64-used)/4)));}
module.exports={DAY,BAR,WEEK,SPECS,spec,anchors,schedule,feasibility,simulate,ensemble,capacity};
