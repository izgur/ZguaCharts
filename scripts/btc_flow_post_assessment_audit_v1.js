'use strict';
// Post-assessment diagnosis only. Reads the two completed original-study snapshots;
// never raw journals, event-study observations, alternate thresholds or new outcomes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const p=require('./btc_prospective_flow_v1'),d=require('./btc_prospective_diagnostics_v1'),a=require('./audit_btc_flow_gate_v1');
const edge=require('./btc_spot_flow_edge_audit'),costs=require('./btc_research_cost_views');
const ROOT=path.resolve(__dirname,'..'),OUT=path.join(ROOT,'reports/research-campaigns/btc-flow-post-assessment-audit-v1-20261215');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f));
function diagnosticWindow(plan,stage){
 assert(['development','validation'].includes(stage));
 const start=stage==='development'?plan.developmentStart:plan.validationStart,end=stage==='development'?plan.developmentEnd:plan.validationEnd;
 // Pure legacy diagnostic functions name their guard development*. This local view
 // maps ONLY those guards to the completed stage. The real plan is never mutated.
 return {...plan,developmentStart:start,developmentEnd:end,validationStart:end};
}
function verifyScope(snapshot,plan,stage){
 const view=diagnosticWindow(plan,stage);
 assert.equal(snapshot.bounds.start,view.developmentStart);assert.equal(snapshot.bounds.end,view.developmentEnd);
 assert(snapshot.asOfMs>=snapshot.bounds.end);
 d.checkSnapshot(snapshot,view);
 for(const row of snapshot.assessment.rows){assert.equal(row.symbol,'BTCUSDT');assert.equal(row.category,'spot');assert.equal(row.source,'bybit');}
 return view;
}
function cashReturn(entry,exit,feePct,slipBps){
 const units=1/(entry*(1+slipBps/10000)*(1+feePct/100));
 return (units*exit*(1-slipBps/10000)*(1-feePct/100)-1)*10000;
}
function inspect(snapshot,plan,stage,saved){
 const view=verifyScope(snapshot,plan,stage),coverage=d.coverage(snapshot,view),funnels=d.funnel(snapshot,view),arithmetic=a.audit(snapshot,view);
 for(const frame of funnels)for(const rule of frame.rules){
  const r=saved.results.find(x=>x.intendedTimeframe===frame.timeframe&&x.rule===rule.rule);assert(r);
  for(const [actual,expected]of [[rule.flowFiltered,r.filtered],[rule.priceOnlyBaseline,r.baseline]])
   for(const k of Object.keys(expected))assert.equal(actual[k],expected[k],'Frozen cohort/return mismatch: '+frame.timeframe+'/'+rule.rule+'/'+k);
 }
 const built=p.buildRows(snapshot.assessment,snapshot.availabilityByMinuteMs,snapshot.asOfMs,plan,snapshot.bounds);
 const index=new Map(snapshot.assessment.rows.map(r=>[r.minute,r]));let mismatches=0;
 for(const row of built.rows){const x=index.get(row.entryTime),y=index.get(row.exitTime);
  for(const [key,fee,slip]of [['grossBps',0,0],['bybitFeesOnlyBps',.1,0],['netBps',.1,2],['doubleCostNetBps',.2,4],['euNetBps',.25,2]])
   if(Math.abs(row[key]-cashReturn(x.open,y.open,fee,slip))>1e-8)mismatches++;
 }
 assert.equal(mismatches,0);assert(arithmetic.every(x=>x.featureFormulaMismatches===0&&x.signedNotionalMismatchOccurrences===0));
 return {stage,coverage,funnels,arithmetic,alignedRowsChecked:built.rows.length,cashReturnMismatches:mismatches,
  scope:'Completed original prospective study only. No threshold fitting, alternate strategy scoring or event validation access.'};
}
function markdown(report){
 const lines=['# Original BTC flow study: post-assessment audit','',
 'Both completed original-stage snapshots reproduced. This is diagnostic reuse, not new independent evidence. Reserved event validation and final holdouts were not accessed.','',
 '| Stage | Proven minutes | Coverage | Missing | Partial |','|---|---:|---:|---:|---:|'];
 for(const s of report.stages){const c=s.coverage;lines.push(`| ${s.stage} | ${c.publicationProvenMinutes}/${c.expectedClosedMinutes} | ${c.publicationCoveragePct.toFixed(2)}% | ${c.missingMinutes} | ${c.partialMinutes} |`);}
 lines.push('','| Stage/frame | Scheduled | Features valid | Outcome complete | Proxy aligned |','|---|---:|---:|---:|---:|');
 for(const s of report.stages)for(const f of s.funnels)lines.push(`| ${s.stage}/${f.timeframe} | ${f.scheduledDecisions} | ${f.validFeatures} | ${f.completeOutcome} | ${f.alignedOutcome} |`);
 lines.push('','| Stage/frame/rule | Momentum | Taker passes | Depth passes | Episodes | Mean gross bps | Fees-only bps | Net bps |','|---|---:|---:|---:|---:|---:|---:|---:|');
 const fmt=x=>x===null?'N/A':x.toFixed(3);
 for(const s of report.stages)for(const f of s.funnels)for(const r of f.rules){const n=r.evaluableOutcomeEvidence,v=r.flowFiltered;lines.push(`| ${s.stage}/${f.timeframe}/${r.rule} | ${n.momentumPass} | ${n.takerPassAfterMomentum} | ${n.depthPassAfterTaker} | ${v.count} | ${fmt(v.grossBps)} | ${fmt(v.bybitFeesOnlyBps)} | ${fmt(v.netBps)} |`);}
 lines.push('','Spot fees are assumed global Bybit 0.1% per side; net separately deducts 2bps per side slippage. EU 0.25% and doubled costs retained in JSON. Account fees unverified. These are average proxy episode returns, not executable fills or portfolio returns.',
 '',...report.findings.map(x=>'- '+x),'','A different hypothesis needs a separately registered study and new unreserved confirmation evidence; this audit authorizes no tuning, promotion, new observer or collection extension.');return lines.join('\n')+'\n';
}
function main(){
 assert.equal(process.env.ZGUA_LOCAL_ONLY,'1');assert.equal(process.argv.length,2);
 const plan=p.prepare();assert(Date.now()>=plan.validationEnd,'Original validation still locked');p.verify(plan);
 const sources=['scripts/btc_flow_post_assessment_audit_v1.js','scripts/btc_prospective_flow_v1.js','scripts/btc_prospective_diagnostics_v1.js','scripts/audit_btc_flow_gate_v1.js','scripts/btc_spot_execution_quality.js','scripts/btc_spot_flow_edge_audit.js','scripts/btc_research_cost_views.js'];
 const pins=Object.fromEntries(sources.map(f=>[f,hash(fs.readFileSync(path.join(ROOT,f)))]));
 const inputs={},stages=[];
 for(const [stage,key]of [['development','development-final'],['validation','validation']]){
  const saved=p.verifySaved(key,plan);
  for(const suffix of ['.json','.json.receipt.json','-input.json','-input.receipt.json']){const f=key+suffix;inputs[f]=hash(fs.readFileSync(path.join(p.DIR,f)));}
  stages.push(inspect(read(path.join(p.DIR,key+'-input.json')),plan,stage,saved));
 }
 const report={at:new Date().toISOString(),paperOnly:true,symbol:'BTCUSDT',market:'spot',diagnosticOnly:true,sources:pins,inputs,stages,
  reservedEventValidationRead:false,reservedFinalHoldoutRead:false,thresholdsChanged:false,
  findings:['The frozen +0.5 signed taker imbalance requires 75% buy notional, not 50%.','Low episode counts were already apparent during development; the study failed feasibility before validation. Keeping it frozen protected integrity but did not make it promising.',
  'Feature formulas and saved cohort cost views reproduce; raw trade-side correctness and complete delivery cannot be established from aggregate snapshots alone.',
  'Sparse cohorts cannot establish profitability or a dependable loss estimate. They do establish failure of the registered sample gates. No thresholds are relaxed.']};
 p.verify(plan);for(const[f,h]of Object.entries(inputs))assert.equal(hash(fs.readFileSync(path.join(p.DIR,f))),h);
 fs.mkdirSync(OUT,{recursive:true});const file=path.join(OUT,'audit.json');
 if(fs.existsSync(file)){const old=read(file),receipt=read(file+'.receipt.json');assert.equal(hash(fs.readFileSync(file)),receipt.sha256);assert.deepEqual(old.sources,pins);assert.deepEqual(old.inputs,inputs);console.log('Existing completed audit preserved');return;}
 const body=JSON.stringify(report,null,2);fs.writeFileSync(file,body,{flag:'wx'});const md=markdown(report);fs.writeFileSync(path.join(OUT,'audit.md'),md,{flag:'wx'});
 fs.writeFileSync(file+'.receipt.json',JSON.stringify({sha256:hash(body),markdownSha256:hash(md)},null,2),{flag:'wx'});
 console.log(JSON.stringify({file,stages:stages.map(s=>({stage:s.stage,coveragePct:s.coverage.publicationCoveragePct,formulas:s.arithmetic,cashReturnMismatches:s.cashReturnMismatches,funnels:s.funnels}))}));
}
module.exports={diagnosticWindow,verifyScope,cashReturn,inspect};if(require.main===module)main();
