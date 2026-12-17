'use strict';
const a=require('node:assert/strict'),R=require('../scripts/btc_4h_history_queue_rules_v1');
function units(){const inherited=require('./btc_4h_history_queue_v1').units(),{workerAllowed,sessionDecision}=require('../scripts/btc_4h_history_queue_v2');const s=R.SPECS[0];
for(const spec of [s.id,s.control,R.BREAKOUT])a(workerAllowed({spec,scenario:'base'},s));
a(!workerAllowed({spec:'unknown',scenario:'base'},s));a(!workerAllowed({spec:s.id,scenario:'base',extra:true},s));
const now=Date.parse('2026-12-04T12:00:00Z');a.equal(sessionDecision([],now),'step');a.equal(sessionDecision([{utcDay:'2026-12-04'}],now),'reuse');a.equal(sessionDecision(Array(6).fill({}),now),'finish');
return {passed:true,fixtureOnly:true,inherited,executionRepair:['both unchanged controls admitted','candidate admitted','unknown worker refused','extra fields refused','same daily/queue bounds']};}
module.exports={units};if(require.main===module)console.log(JSON.stringify(units()));
