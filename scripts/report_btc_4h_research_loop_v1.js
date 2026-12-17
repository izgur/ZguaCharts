'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const P=require('./btc_plan1_policy_v1'),R=require('./btc_4h_research_loop_rules_v1'),{disableNetwork}=require('./btc_plan1_v1');
const ROOT=path.resolve(__dirname,'..'),DIR=path.join(ROOT,'reports/research-campaigns/btc-4h-ongoing-research-v1');
function main(){if(process.env.ZGUA_LOCAL_ONLY!=='1'||process.argv.length!==2)throw Error('Local-only, no arguments');disableNetwork();if(fs.existsSync(path.join(DIR,'worker.lock')))throw Error('Wait for active coordinator');
 const p=P.verified(DIR,'policy.json'),policyHash=P.objectHash(p);for(const[n,h]of Object.entries(p.sources))assert.equal(P.hash(fs.readFileSync(path.join(ROOT,n))),h);
 const ledgerFile=path.join(DIR,'experiments.jsonl');if(!fs.existsSync(ledgerFile)){console.log('No completed candidate evidence');return;}const raw=fs.readFileSync(ledgerFile),ledgerHash=P.hash(raw),rows=raw.toString().trim().split(/\r?\n/).map(JSON.parse),seen=new Set();
 const obs=rows.map(row=>{assert.match(row.file,/^trial-[a-f0-9]{24}\.json$/);assert(!seen.has(row.genomeKey));seen.add(row.genomeKey);const r=P.verified(DIR,row.file);assert.equal(r.policyHash,policyHash);assert.equal(R.key(r.genome),row.genomeKey);assert.equal(P.hash(fs.readFileSync(path.join(DIR,row.file))),row.resultHash);
 for(const c of r.cells){assert.match(c.file,/^cell-[a-f0-9]{24}\.json$/);const cell=P.verified(DIR,c.file);assert.equal(P.hash(fs.readFileSync(path.join(DIR,c.file))),c.resultHash);assert.equal(cell.spec,r.id);assert.equal(cell.from,P.FROM);assert.equal(cell.to,P.END);}return r;});
 const batches=fs.readdirSync(DIR).filter(n=>/^batch-\d{6}\.json$/.test(n)).sort();for(const n of fs.readdirSync(DIR).filter(n=>/^batch-\d{6}\.started\.json$/.test(n)))assert(fs.existsSync(path.join(DIR,n.replace('.started.json','.json'))),'Interrupted batch requires audit');
 for(const n of batches){const b=P.verified(DIR,n);assert.equal(b.markdownHash,P.hash(fs.readFileSync(path.join(DIR,n.replace('.json','.md')))));}
 const ranking=[...obs].sort((a,b)=>R.score(b)-R.score(a)||R.key(a.genome).localeCompare(R.key(b.genome))).map(r=>({id:r.id,genome:r.genome,heuristicScore:Number.isFinite(R.score(r))?R.score(r):null,views:r.views,decision:r.decision,failures:r.gate.failures}));
 const name='progress-'+ledgerHash.slice(0,24),sourceHash=P.hash(fs.readFileSync(__filename));if(fs.existsSync(path.join(DIR,name+'-completion.json'))){const done=P.verified(DIR,name+'-completion.json'),saved=P.verified(DIR,name+'.json');assert.equal(saved.ledgerHash,ledgerHash);assert.equal(saved.sourceHash,sourceHash);assert.equal(done.resultHash,P.hash(fs.readFileSync(path.join(DIR,name+'.json'))));assert.equal(done.markdownHash,P.hash(fs.readFileSync(path.join(DIR,name+'.md'))));console.log('Cumulative progress verified/preserved');return;}
 const report={at:new Date().toISOString(),sourceHash,policyHash,ledgerHash,symbol:'BTCUSDT',timeframe:'4h',market:'spot',developmentOnly:true,independentValidation:false,validationRead:false,promotionAllowed:false,completedBatches:batches.length,completedCandidates:obs.length,
  ranking,manualDevelopmentReviewCandidates:obs.filter(r=>r.gate.pass).map(r=>r.id),nextUnscoredProposal:R.planBatch(obs,batches.length),
  costs:{spotFeePctPerSide:.1,slippageBpsPerSide:2,euSensitivityFeePctPerSide:.25,actualAccountFeesVerified:false},
  rankingMeaning:'Adaptive search priority only, not a proof of edge or strategy qualification. The highest-ranked result can still lose money or fail every gate. Next proposal is unscored and not yet registered.',
  continuation:'Coordinator remains scheduled; finishing six candidates does not stop research. Registered grammar exhaustion requires a separately versioned mechanism, not silent source edits.'};
 const f=n=>n===null?'N/A':n.toFixed(3);const md=['# Ongoing BTCUSDT4h historical research progress','',report.at,'',report.rankingMeaning,'','| Candidate | Scenario | N | Gross % | Fees only % | Net % | DD % |','|---|---|---:|---:|---:|---:|---:|'];
 for(const r of ranking)for(const v of r.views)md.push('| '+r.id+' | '+v.scenario+' | '+v.count+' | '+f(v.grossPct)+' | '+f(v.feesOnlyPct)+' | '+f(v.netPct)+' | '+f(v.drawdownPct)+' |');
 md.push('','Jan2022-Oct6 2025 reused spot DEVELOPMENT total returns, not annualized. Assumed fee0.1%/side; net separately deducts2bps/side slippage. Double both, EU0.25%/side; delay extra4h. Account fees unverified.', '',report.continuation,'','## Next unscored research proposal');
 for(const c of report.nextUnscoredProposal)md.push('- '+c.id+': '+JSON.stringify(c.genome)+'; '+c.reason+(c.parent?'; parent '+c.parent:''));
 for(const r of ranking)md.push('',r.id+': '+r.decision+'; '+r.failures.join(', '));
 P.writeOnce(DIR,name+'.json',report);fs.writeFileSync(path.join(DIR,name+'.md'),md.join('\n'),{flag:'wx'});P.writeOnce(DIR,name+'-completion.json',{resultHash:P.hash(fs.readFileSync(path.join(DIR,name+'.json'))),markdownHash:P.hash(fs.readFileSync(path.join(DIR,name+'.md')))});
 console.log(JSON.stringify({report:path.join(DIR,name+'.md'),completedBatches:report.completedBatches,completedCandidates:report.completedCandidates,top:ranking[0]||null,nextProposal:report.nextUnscoredProposal,continuesAutomatically:true}));
}
if(require.main===module){try{main();}catch(e){console.error(e.stack);process.exitCode=1;}}
