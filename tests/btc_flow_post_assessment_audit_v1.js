'use strict';
const assert=require('node:assert/strict'),a=require('../scripts/btc_flow_post_assessment_audit_v1'),e=require('../scripts/btc_spot_flow_edge_audit'),c=require('../scripts/btc_research_cost_views');
const plan={developmentStart:0,developmentEnd:60000,validationStart:60000,validationEnd:120000};const before=JSON.stringify(plan);
assert.equal(a.diagnosticWindow(plan,'validation').developmentStart,60000);assert.equal(JSON.stringify(plan),before);assert.throws(()=>a.diagnosticWindow(plan,'event-validation'));
assert.throws(()=>a.verifyScope({bounds:{start:0,end:120000}},plan,'validation'));
const minutes=Array.from({length:16},()=>({open:100,close:100,buyNotional:75,sellNotional:25,meanDepthImbalance:.1}));assert.equal(e.features(minutes).takerImbalance,.5);
minutes.forEach(r=>{r.buyNotional=50;r.sellNotional=50;});assert.equal(e.features(minutes).takerImbalance,0);
for(const entry of [1,100,100000])for(const ratio of [.9,1,1.1])for(const fee of [0,.1,.2,.25])for(const slip of [0,2,4])assert(Math.abs(a.cashReturn(entry,entry*ratio,fee,slip)-c.spotNet(entry,entry*ratio,fee,slip))<1e-8);
assert(a.cashReturn(100,100,.1,2)<-23.9);console.log('Isolated audit fixtures passed: stage scope, plan immutability, imbalance semantics and independent cash accounting');
