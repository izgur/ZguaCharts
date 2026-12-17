'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const p=require('./btc_prospective_flow_v1'),q=require('./btc_spot_execution_quality'),e=require('./btc_spot_flow_edge_audit'),P=require('./btc_plan1_policy_v1');
const root=path.resolve(__dirname,'..'),out=path.join(root,'reports/research-campaigns/btc-flow-post-assessment-audit-v1-20261215'),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function main(){assert.equal(process.env.ZGUA_LOCAL_ONLY,'1');const plan=p.prepare();assert(Date.now()>=plan.validationEnd);const flow=[];
 for(const key of ['development-final','validation']){const saved=p.verifySaved(key,plan),s=JSON.parse(fs.readFileSync(path.join(p.DIR,key+'-input.json'))),op=[];
  for(let t=s.bounds.start;t<s.bounds.end;t+=900000)op.push({decisionTimeMs:t});
  const joins=q.joinSpotExecutionOpportunities({assessment:s.assessment,opportunities:op,availabilityByMinuteMs:s.availabilityByMinuteMs,windowMinutes:16,lagMinutes:1,maxAgeMs:1200000});
  const passing=joins.filter(j=>j.accepted).map(j=>({j,f:e.features(j.minutes)})).filter(x=>x.f&&x.f.takerImbalance>=plan.thresholds.takerImbalance);
  flow.push({key,inputHash:saved.inputHash,passing15mFeatureWindows:passing.length,examples:passing.map(x=>({decision:new Date(x.j.decisionTimeMs).toISOString(),features:x.f}))});
 }
 const d=path.join(root,'reports/research-campaigns/btc-4h-ongoing-research-v1'),ledger=fs.readFileSync(path.join(d,'experiments.jsonl'),'utf8'),rows=ledger.trim().split(/\r?\n/).map(JSON.parse),groups=new Map(),failures={},families={};
 for(const r of rows){const t=P.verified(d,r.file);assert.equal(hash(fs.readFileSync(path.join(d,r.file))),r.resultHash);
  const fingerprints=t.cells.map(c=>{const cell=P.verified(d,c.file);assert.equal(hash(fs.readFileSync(path.join(d,c.file))),c.resultHash);return {scenario:cell.scenario,trades:cell.trades};});
  const signature=hash(JSON.stringify(fingerprints));if(!groups.has(signature))groups.set(signature,[]);groups.get(signature).push(t.id);
  families[t.genome.family]=(families[t.genome.family]||0)+1;for(const f of t.gate.failures)failures[f]=(failures[f]||0)+1;
 }
 const report={at:new Date().toISOString(),sourceHash:hash(fs.readFileSync(__filename)),paperOnly:true,diagnosticOnly:true,flow,
  history:{ledgerHash:hash(ledger),testedVariants:rows.length,distinctExactFourScenarioTradePaths:groups.size,duplicateVariantsBeyondFirst:rows.length-groups.size,duplicateGroups:[...groups.values()].filter(g=>g.length>1),families,failureCounts:failures},
  caveats:['Exact duplicate paths are descriptive on this inspected history; they do not prove future rule equivalence. No candidates were removed or rescored.','Shared November28 decision across the three flow horizons is one event, with different outcomes; it is not three independent signal discoveries.','No raw journals, new outcomes, event validation, alternate thresholds or reserved final holdouts were accessed.']};
 const file=path.join(out,'supplement.json');if(fs.existsSync(file))throw Error('Supplement already exists; preserve for audit');
 const body=JSON.stringify(report,null,2);fs.writeFileSync(file,body,{flag:'wx'});fs.writeFileSync(file+'.receipt.json',JSON.stringify({sha256:hash(body)}),{flag:'wx'});console.log(JSON.stringify({flow:flow.map(x=>({key:x.key,passing15mFeatureWindows:x.passing15mFeatureWindows,validationExamples:x.key==='validation'?x.examples:undefined})),history:report.history}));
}
if(require.main===module)main();
