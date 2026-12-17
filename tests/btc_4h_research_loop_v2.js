'use strict';
const assert=require('node:assert/strict'),R=require('../scripts/btc_4h_research_loop_rules_v2');
function units(){assert.equal(R.SPACE.length,18);assert.equal(new Set(R.SPACE.map(R.id)).size,18);assert.throws(()=>R.genome({family:'future',setting:0,exit:'managed'}));
 const f=Array.from({length:650},(_,i)=>({time:i*14400,close:100+i*.01,high:101+i*.01,low:99+i*.01,atr14:2}));
 for(const g of R.SPACE){assert.equal(R.condition(f,620,g),R.condition(f.slice(0,621),620,g));assert(R.id(g).includes('4h'));assert(R.parameters(g).maxHoldBars<=120);}
 const breakout=f.map(b=>({...b}));breakout[620].close=200;assert(R.condition(breakout,620,{family:'breakout',setting:0,exit:'bracket'}));assert(!R.condition(f,620,{family:'breakout',setting:0,exit:'bracket'}));
 const controlled=f.map(b=>({...b})),cf=R.features(controlled);cf.ema200[620]=100;cf.ema200[614]=99;cf.rsi[619]=34;cf.rsi[620]=36;assert(R.condition(controlled,620,{family:'pullback',setting:0,exit:'channel'}));cf.rsi[620]=34;assert(!R.condition(controlled,620,{family:'pullback',setting:0,exit:'channel'}));
 cf.ema20[620]=100;cf.mean[619]=110;cf.sd[619]=1;cf.mean[620]=106;cf.sd[620]=1;controlled[619].close=108;controlled[620].close=105;assert(R.condition(controlled,620,{family:'range',setting:0,exit:'managed'}));cf.ema20[620]=110;assert(!R.condition(controlled,620,{family:'range',setting:0,exit:'managed'}));
 const coordinator=require('../scripts/btc_4h_research_loop_v2');assert.equal(coordinator.capacity(64,0),0);assert.equal(coordinator.capacity(36,8),3);assert.equal(coordinator.capacity(60,0),1);assert(!coordinator.workerAllowed('unknown',{controls:[]},{candidates:[]}));
 assert.equal(R.features(Array.from({length:30},()=>({close:100}))).rsi.at(-1),50);
 const screened=R.feasibility(f,600*14400,650*14400);assert(screened.every(x=>!x.eligible));assert(screened.every(x=>x.rawEntryOpportunities<100));
 const selected=R.planBatch([],0),later=R.planBatch(selected,1);assert(!later.some(x=>selected.some(y=>x.id===y.id)));assert.equal(R.planBatch(R.SPACE.map(genome=>({genome})),6).length,0);
 const parent={names:[],isStrategy:()=>false,candidates:()=>[{id:R.MOMENTUM,params:{}}],entry:()=>({passed:false}),exit:()=>null};const adapter=R.create(parent);assert.equal(adapter.candidates().length,19);
 const c=adapter.candidates()[1];assert(adapter.entry(f,620,{position:{}},{strategyName:c.id}).blockers.includes('alreadyInPosition'));
 assert.equal(adapter.exit(f,620,{entryIndex:500},{strategyName:c.id}).kind,'close-signal');
 return {passed:true,fixtureOnly:true,checks:['18 unique 4h hypotheses','future append invariance','flat RSI defined','necessary sample gate','no repeated candidate','declared exhaustion','position blocking','fixed time exit']};}
module.exports={units};if(require.main===module)console.log(JSON.stringify(units()));
