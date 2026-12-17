'use strict';
const assert=require('node:assert/strict');
function route(s){for(const k of ['v2Remaining','allocationRemaining','attemptsToday'])assert(Number.isInteger(s[k])&&s[k]>=0,'Invalid queue state');assert(s.attemptsToday<=64,'Shared strategy budget exceeded');if(s.v2Remaining===0&&s.allocationRemaining===0)return 'complete';const needed=(s.v2Remaining?s.minimumV2Attempts:s.minimumAllocationAttempts)??4;assert(Number.isInteger(needed)&&needed>=4&&needed<=12,'Invalid group budget');if(64-s.attemptsToday<needed)return 'budget-wait';return s.v2Remaining?'v2':'allocation';}
function workflow(io,execute=true){const actions=[],initial=io.status();let current=initial;if(!execute)return {initial,current,actions,next:route(current)};
 if(route(current)==='v2'){io.step('v2');actions.push('step-v2');current=io.status();assert(current.v2Remaining<=initial.v2Remaining,'V2 queue grew during invocation');if(current.v2Remaining<initial.v2Remaining){io.reports('v2');actions.push('report-v2');}}
 if(route(current)==='allocation'){const before=current.allocationRemaining;io.step('allocation');actions.push('step-allocation');current=io.status();assert(current.allocationRemaining<=before,'Allocation queue grew during invocation');}
 return {initial,current,actions,next:route(current)};}
module.exports={route,workflow};
