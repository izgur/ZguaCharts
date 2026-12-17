const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {buildReport, formatReport, timestamp, variantSummary, exploratoryCells} = require('../scripts/research_status');
const base = path.resolve(__dirname, '../reports/research-campaigns');
const data = new Map();
const put = (dir, file, value) => data.set(path.join(base, dir, file), typeof value === 'string' ? value : JSON.stringify(value));
const io = {
  readdirSync(dir) {
    const children = new Map();
    for (const file of data.keys()) {
      const relative = path.relative(dir, file);
      if (relative.startsWith('..')) continue;
      const parts = relative.split(path.sep);
      children.set(parts[0], parts.length > 1);
    }
    return [...children].map(([name, directory]) => ({name, isDirectory: () => directory, isFile: () => !directory, isSymbolicLink: () => false}));
  },
  statSync(file) { return {size: Buffer.byteLength(data.get(file))}; },
  readFileSync(file) { return data.get(file); }
};
const now = Date.parse('2026-10-29T22:00:00Z');
const build = extra => buildReport({base, io, now, readLedger: () => null, ...extra});
assert.equal(build().observers.length, 0);
assert.match(formatReport(build()), /no observer snapshots/);
put('btc-1h-test', 'research-observer.json', {start: 100, paperOnly: true});
put('btc-1h-test', 'watch-status.json', {at: '2026-10-29T21:00:00Z', ok: true});
put('btc-1h-test', 'development.json', {status: 'REJECTED', gate: {failures: ['insufficient_trades']}});
put('btc-1h-test', 'observer-200.started.json', {});
put('btc-1h-test', 'research-observer-ledger.jsonl', 'x'.repeat(100000) + '\n' + JSON.stringify({from: 100, to: 200, rows: [{id: 'control', metrics: {trades: 0, returnPct: 0, blockers: {gate: 3, unused: 0}}}]}) + '\n');
// Exercise the actual bounded guard against an in-memory file, without fixture writes.
const originals = Object.fromEntries(['existsSync', 'openSync', 'fstatSync', 'readSync', 'closeSync'].map(k => [k, fs[k]]));
let bytesRead = 0, closed = false;
try {
  const ledger = Buffer.from(data.get(path.join(base, 'btc-1h-test/research-observer-ledger.jsonl')));
  fs.existsSync = file => data.has(file);
  fs.openSync = () => 123;
  fs.fstatSync = () => ({size: ledger.length});
  fs.readSync = (fd, buffer, offset, length, position) => { bytesRead += length; return ledger.copy(buffer, offset, position, position + length); };
  fs.closeSync = () => { closed = true; };
  const report = buildReport({base, io, now});
  assert.equal(report.observers[0].forward.rows[0].trades, 0);
  assert.deepEqual(report.observers[0].forward.rows[0].blockers, {gate: 3});
  assert.deepEqual(report.observers[0].development.gateFailures, ['insufficient_trades']);
  assert(!report.warnings.some(w => /audit required/.test(w)));
  assert.equal(bytesRead, 65536);
  assert(closed);
} finally { Object.assign(fs, originals); }
assert(build().warnings.some(w => /audit required/.test(w)));
assert(build({readLedger: () => { throw Error('partial tail'); }}).warnings.some(w => /partial tail/.test(w)));
put('btc-diagnostics-new', 'status.json', '{');
put('btc-diagnostics-new', 'progress.json', {failures: [{name: 'coverage', error: 'gap'}], jobs: [{ok: false}]});
put('btc15m-entry-new', 'status.json', {phase: 'complete'});
put('btc15m-entry-new', 'summary.json', {qualified: 0, results: [null, {id: '15m:test', blocks: {partial: null, later: {adequateSample: false, net: -1}}}]});
put('btc15m-entry-wrong', 'plan.json', {symbol: 'ETHUSDT'});
put('btc15m-entry-live', 'plan.json', {paperOnly: false});
put('eth-entry-test', 'status.json', {phase: 'running'});
const report = build();
assert.equal(report.experiments.length, 2);
assert(report.warnings.some(w => /unreadable or partial/.test(w)));
assert.equal(report.experiments.find(e => e.kind === 'diagnostic').failures[0].name, 'coverage');
assert.deepEqual(report.experiments.find(e => e.qualified === 0).gateFailures[0].failures, ['later: insufficient_trades', 'later: nonpositive_net']);
assert.match(formatReport(report), /monitoring \(frozen hypotheses\)/);
assert.match(formatReport(report), /entry experiment \(new research\)/);
assert(report.warnings.some(w => /btc15m-entry-location-v3.*missing/.test(w)));
put('btc15m-entry-location-v3', 'plan.json', {symbol: 'BTCUSDT', paperOnly: true});
const historical = {status: 'REJECTED', gate: {pass: false, failures: ['insufficient_trades']},
  validation: 'REUSED_DEVELOPMENT_ONLY', screenedHypotheses: [], summary: [
    {id: '15m:retest', tactic: 'BreakoutRetestV3', block: 'first', stress: 'base', metrics: {trades: 29, net: 0, profitFactor: 1.19, drawdownPct: 15.01}, funnel: {setups: 8}, byRegime: {bull: 1}},
    {id: '15m:retest', tactic: 'BreakoutRetestV3', block: 'later', stress: 'base', metrics: {trades: 30, net: 1, profitFactor: 1.2, drawdownPct: 15}},
    {id: '15m:continuation', block: 'later', stress: 'double-cost', metrics: {trades: 40, net: -1, profitFactor: .9, drawdownPct: 5}}
  ]};
put('btc15m-entry-location-v3', 'development-report.json', historical);
for (const phase of ['preparing', 'historical', 'forward-observation', 'complete', 'failed']) {
  put('btc15m-entry-location-v3', 'status.json', {phase, done: 7, total: 24, at: '2026-10-29T22:00:00Z'});
  const snapshot = build({readLedger: file => file.endsWith('forward-ledger.jsonl') ? {
    from: 100, to: 200, paperOnly: true, rows: [{id: 'control', tactic: '15m:BreakoutRetestV3', metrics: {trades: 2, net: -5, returnPct: -.05, profitFactor: .7}, funnel: {setups: 10, fills: 2}}]
  } : null});
  const main = snapshot.experiments.find(e => e.name === 'btc15m-entry-location-v3');
  assert.equal(main.status, phase);
  assert.equal(main.forward.rows[0].net, -5);
  assert.deepEqual(main.forward.rows[0].funnel, {setups: 10, fills: 2});
  assert.deepEqual(main.historicalGate.failures, ['insufficient_trades']);
  assert.match(formatReport(snapshot), /unvalidated observation; not optimizing/);
  assert.match(formatReport(snapshot, {details: true}), /observe 14 days then review only/);
  assert.equal(main.exploratoryScreen.screened, 0);
  assert.deepEqual(main.exploratoryScreen.cells[0].failures, ['insufficient_trades', 'nonpositive_net', 'low_profit_factor', 'excessive_drawdown']);
  assert.deepEqual(main.exploratoryScreen.cells[1].failures, []);
  assert.equal(main.exploratoryScreen.cells[2].stress, 'double-cost');
  const compact = formatReport(snapshot), detailed = formatReport(snapshot, {details: true});
  assert.match(compact, /progress=7\/24/);
  assert.match(compact, /screened=0/);
  assert.match(compact, /REUSED_DEVELOPMENT_ONLY \(not independent validation\)/);
  assert(!compact.includes('funnel=') && !compact.includes('exploratory cell'));
  assert.match(detailed, /funnel=\{"setups":10,"fills":2\}/);
  assert.match(detailed, /exploratory cell 15m:retest.*block="first" stress="base"/);
  const withoutFooter = {...snapshot, warnings: [], note: ''};
  assert.equal(formatReport(withoutFooter).trimEnd().split('\n').length, 1 + 2 * (snapshot.observers.length + snapshot.experiments.length));
  assert.equal(JSON.parse(JSON.stringify(snapshot)).experiments.find(e => e.name === main.name).exploratoryScreen.cells.length, 3);
}
assert.deepEqual(variantSummary({rows: [{trades: 2, returnPct: -1}, {trades: 2, returnPct: 3}, {trades: 0, returnPct: 0}, {trades: null, returnPct: null}]}),
  {active: 2, total: 4, unknownActivity: 1, minReturnPct: -1, maxReturnPct: 3});
assert.equal(variantSummary(null).total, null);
assert.deepEqual(exploratoryCells([{metrics: {}}])[0].failures, ['unknown_trades', 'unknown_net', 'unknown_profitFactor', 'unknown_drawdownPct']);
assert.deepEqual(exploratoryCells([null]), []);
const unbounded = {id: '15m:unbounded', block: 'later', stress: 'base',
  metrics: {trades: 29, net: 10, profitFactor: null, profitFactorUnbounded: true, drawdownPct: 0}};
assert.deepEqual(exploratoryCells([unbounded])[0].failures, ['insufficient_trades']);
assert.deepEqual(exploratoryCells([{...unbounded, metrics: {...unbounded.metrics, trades: 30}}])[0].failures, []);
assert.deepEqual(exploratoryCells([{...unbounded, metrics: {...unbounded.metrics, profitFactorUnbounded: false}}])[0].failures, ['insufficient_trades', 'unknown_profitFactor']);
const explicitFailures = [{id: '15m:retest', block: 'first', stress: 'base', failures: ['saved_screen_reason']},
  {id: '15m:retest', block: 'later', stress: 'double-cost', failures: ['cost_screen_reason']}];
const savedCells = exploratoryCells(historical.summary, explicitFailures);
assert.deepEqual(savedCells[0].failures, ['saved_screen_reason']);
assert.deepEqual(savedCells[1].failures, []);
assert.equal(savedCells.at(-1).stress, 'double-cost');
assert.deepEqual(savedCells.at(-1).failures, ['cost_screen_reason']);
assert(exploratoryCells(historical.summary, []).every(cell => cell.failures.length === 0));
put('btc15m-entry-location-v3', 'development-report.json', {...historical, screenFailures: explicitFailures});
const authoritative = build();
const savedScreen = authoritative.experiments.find(e => e.name === 'btc15m-entry-location-v3').exploratoryScreen;
assert.equal(savedScreen.failureSource, 'saved screenFailures');
assert.equal(savedScreen.screened, 0);
assert.deepEqual(savedScreen.cells[0].failures, ['saved_screen_reason']);
assert.match(formatReport(authoritative), /saved_screen_reason/);
assert.match(formatReport(authoritative, {details: true}), /cost_screen_reason/);
assert.match(formatReport(authoritative), /REUSED_DEVELOPMENT_ONLY \(not independent validation\)/);
const correlated = {...report, observers: [{...report.observers[0], variants: undefined, forward: {rows: [{id: 'correlated-a', trades: 99, returnPct: -1}, {id: 'correlated-b', trades: 99, returnPct: 2}]}}], experiments: [], warnings: []};
assert.match(formatReport(correlated), /active variants=2\/2.*min\/max=-1\/2/);
assert(!formatReport(correlated).includes('198'));
assert(build({readLedger: () => { throw Error('partial forward tail'); }}).warnings.some(w => /forward-ledger.jsonl.*partial forward tail/.test(w)));
const terminal = {phase: 'complete', forwardSkipped: true, review: 'NO_QUALIFYING_EXPLORATORY_HYPOTHESES', done: 24, total: 24};
put('btc15m-entry-location-v3', 'status.json', terminal);
const skipped = build();
const skippedMain = skipped.experiments.find(e => e.name === 'btc15m-entry-location-v3');
assert.equal(skippedMain.forward, null);
assert.equal(skippedMain.forwardSkipped, true);
assert.equal(skippedMain.review, terminal.review);
assert.equal(skippedMain.forwardStatus, 'not started because screen failed');
assert(!skipped.warnings.some(w => w.includes('btc15m-entry-location-v3')));
for (const details of [false, true]) {
  const output = formatReport(skipped, {details});
  assert.match(output, /not started because screen failed/);
  assert.match(output, /screened=0/);
  assert.match(output, /NO_QUALIFYING_EXPLORATORY_HYPOTHESES/);
}
assert.equal(JSON.parse(JSON.stringify(skipped)).experiments.find(e => e.name === skippedMain.name).forwardStatus, 'not started because screen failed');
for (const status of [{...terminal, phase: 'failed'}, {...terminal, phase: 'forward-observation'},
  {...terminal, forwardSkipped: false}, {...terminal, review: null}]) {
  put('btc15m-entry-location-v3', 'status.json', status);
  assert(build().warnings.some(w => /btc15m-entry-location-v3: forward ledger unavailable/.test(w)));
}
put('btc15m-entry-location-v3', 'status.json', terminal);
put('btc15m-entry-location-v3', 'development-report.json', {...historical, screenedHypotheses: ['15m:qualified']});
assert(build().warnings.some(w => /btc15m-entry-location-v3: forward ledger unavailable/.test(w)));
put('btc15m-entry-location-v3', 'status.json', {phase: 'forward-observation', total: 24});
const observing = build({readLedger: file => file.endsWith('forward-ledger.jsonl') ? {from: 100, to: 200, rows: []} : null});
assert.equal(observing.experiments.find(e => e.name === skippedMain.name).forwardStatus, 'unvalidated observation snapshot');
assert(!observing.warnings.some(w => w.includes('btc15m-entry-location-v3')));
// Completed historical cells count independently of the four frozen configurations.
put('btc15m-entry-location-v3', 'plan.json', {symbol: 'BTCUSDT', paperOnly: true, jobs: [{}, {}, {}, {}]});
put('btc15m-entry-location-v3', 'status.json', {phase: 'complete', forwardSkipped: true, review: terminal.review});
put('btc15m-entry-location-v3', 'development-report.json', {...historical,
  summary: Array.from({length: 24}, (_, i) => ({...historical.summary[i % 3], id: `15m:cell-${i}`}))});
const completed = build();
const completedMain = completed.experiments.find(e => e.name === skippedMain.name);
assert.equal(completedMain.kind, 'completed exploratory experiment');
assert.deepEqual(completedMain.progress, {done: 24, total: 24, job: null});
assert.equal(completedMain.forwardStatus, 'not started because screen failed');
assert(!completed.warnings.some(w => w.includes(completedMain.name)));
for (const details of [false, true]) {
  const output = formatReport(completed, {details});
  assert.match(output, /btc15m-entry-location-v3 \| completed exploratory experiment \| complete/);
  assert.match(output, /not started because screen failed/);
  assert(!output.includes('unvalidated observation; not optimizing'));
  if (!details) assert.match(output, /progress=24\/24/);
  else assert.match(output, /"done":24,"total":24/);
}
assert.equal(JSON.parse(JSON.stringify(completedMain)).progress.total, 24);
assert.equal(timestamp(null), null);
put('btc-entry-comparison-v4', 'plan.json', {symbol:'BTCUSDT',paperOnly:true,jobs:[{},{}],protocol:'Fixed V4 comparison'});
put('btc-entry-comparison-v4', 'status.json', {phase:'complete',done:54,total:54});
put('btc-entry-comparison-v4', 'report.json', {paperOnly:true,validation:'REUSED_DEVELOPMENT_ONLY',qualified:[],review:'NO_QUALIFYING_HYPOTHESES',summary:[{id:'4h-test',block:'first',stress:'base',metrics:{trades:12,net:2,profitFactor:1.3,drawdownPct:1},screenFailures:[]}]});
const v4=build().experiments.find(e=>e.name==='btc-entry-comparison-v4');
assert.equal(v4.kind,'completed exploratory experiment');assert.equal(v4.progress.done,54);assert.equal(v4.exploratoryScreen.screened,0);
assert.deepEqual(v4.exploratoryScreen.cells[0].failures,[]);
assert(!build().warnings.some(w=>w.includes('btc-entry-comparison-v4')));
put('btc-entry-quality-v1','plan.json',{symbol:'BTCUSDT',paperOnly:true});
put('btc-entry-quality-v1','status.json',{phase:'complete',done:54,total:54});
put('btc-entry-quality-v1','report.json',{paperOnly:true,validation:'REUSED_DEVELOPMENT_ONLY',eligible:[],review:'NO_BENCHMARK_QUALIFIED_ENTRY',exitComparison:'SKIPPED_NO_ENTRY_EDGE',freshAssessmentStarted:false,engineAudit:{ok:true},results:[{id:'15m-test',block:'first',horizonBars:4,signal:{count:30,meanNetBps:-1},screenFailures:['no_positive_cost_stressed_lower_bound']}]});
const quality=build().experiments.find(e=>e.name==='btc-entry-quality-v1');
assert.equal(quality.kind,'completed historical entry audit');assert.equal(quality.exploratoryScreen.screened,0);
assert.match(quality.exploratoryScreen.note,/fresh assessment started=false/);
assert.deepEqual(quality.exploratoryScreen.cells[0].failures,['no_positive_cost_stressed_lower_bound']);
assert(!build().warnings.some(w=>w.includes('btc-entry-quality-v1')));
put('btc-opportunity-panels-v1','plan.json',{symbol:'BTCUSDT',paperOnly:true});
put('btc-opportunity-panels-v1','status.json',{phase:'complete',done:216,total:216});
put('btc-opportunity-panels-v1','report.json',{paperOnly:true,validation:'REUSED_DEVELOPMENT_ONLY',eligible:[],selected:[],review:'NO_QUALIFYING_OPPORTUNITY',exitComparison:'SKIPPED_NO_STABLE_CONFIRMED_OPPORTUNITY',freshValidationStarted:false,gates:[{id:'15m-test',episodes:100,positivePanels:0,failures:['no_cost_stressed_edge']}]});
const opportunity=build().experiments.find(e=>e.name==='btc-opportunity-panels-v1');
assert.equal(opportunity.kind,'completed historical opportunity study');assert.equal(opportunity.progress.done,216);assert.equal(opportunity.exploratoryScreen.screened,0);
assert.deepEqual(opportunity.exploratoryScreen.cells[0].failures,['no_cost_stressed_edge']);
put('btc-spot-flow-edge-v1','plan.json',{symbol:'BTCUSDT',paperOnly:true});
put('btc-spot-flow-edge-v1','status.json',{phase:'complete'});
put('btc-spot-flow-edge-v1','report.json',{paperOnly:true,validation:'EXPLORATORY_RECORDED_FLOW_ONLY',data:{eligibleDays:3},strategyExperimentStarted:false,review:'NO_TACTIC_ADVANCEMENT_WITHOUT_EVIDENCE_AND_FEE_CONFIRMATION',results:[{horizonMinutes:15,part:'training',pricePlusFlow:{episodes:0}}],failures:['insufficient_publication_proven_days','actual_account_fees_unconfirmed','15-training:insufficient_samples']});
const flow=build().experiments.find(e=>e.name==='btc-spot-flow-edge-v1');assert.equal(flow.kind,'completed recorded-flow audit');assert.equal(flow.exploratoryScreen.screened,0);assert.match(flow.exploratoryScreen.note,/days=3/);assert.equal(flow.historicalStatus,'No tactic experiment started');
put('btc-spot-flow-followup-v1','plan.json',{symbol:'BTCUSDT',paperOnly:true,maximumCheckpoints:14});
put('btc-spot-flow-followup-v1','status.json',{phase:'waiting-for-data',currentEligibleDays:3,checkpointCount:0,fees:{confirmed:false},readiness:{eligibleDays:3,newPublishedMinutes:59,reason:'ALREADY_ASSESSED_THIS_UTC_DAY',collectionEnd:'2026-11-06T21:57:21Z'},review:'COLLECTION_DEADLINE_REQUIRES_REVIEW'});
const followup=build().experiments.find(e=>e.name==='btc-spot-flow-followup-v1');assert.equal(followup.kind,'bounded recorded-flow followup');assert.match(followup.exploratoryScreen.note,/Eligible days=3\/14/);assert.equal(followup.exploratoryScreen.screened,0);assert.equal(followup.progress.done,0);
assert.equal(timestamp('bad'), null);
put('btc-prospective-flow-v1','plan.json',{symbol:'BTCUSDT',paperOnly:true,developmentStart:now+86400000,developmentEnd:now+2*86400000,validationStart:now+2*86400000,validationEnd:now+3*86400000,familySize:6});
const prospective=build().experiments.find(e=>e.name==='btc-prospective-flow-v1');
assert.equal(prospective.kind,'frozen prospective flow protocol');
assert.equal(prospective.status,'waiting for prospective start');
assert.equal(prospective.progress.total,6);
assert.deepEqual(prospective.qualified,[]);
put('btc-retired-test','research-observer.json',{start:100,paperOnly:true});
put('btc-retired-test','development.json',{status:'REJECTED',gate:{pass:false,failures:['insufficient_trades']}});
put('btc-retired-test','watch-status.json',{ok:false,error:'historic mismatch'});
const hashFixture=file=>require('node:crypto').createHash('sha256').update(data.get(path.join(base,'btc-retired-test',file))).digest('hex');
const retired={symbol:'BTCUSDT',paperOnly:true,decision:'retired_failed_development',developmentFileSha256:hashFixture('development.json'),observerFileSha256:hashFixture('research-observer.json')};
put('btc-retired-test','observer-disposition.json',retired);
const retiredStatus=build().observers.find(e=>e.name==='btc-retired-test');
assert.equal(retiredStatus.status,'retired after failed development');
assert.equal(retiredStatus.error,null);
assert.equal(retiredStatus.previousWatchError,'historic mismatch');
assert.equal(retiredStatus.restartAllowed,false);
put('btc-retired-test','observer-disposition.json',{...retired,developmentFileSha256:'bad'});
assert(build().warnings.some(w=>w.includes('observer disposition does not match')));
const diagnostic={at:'2026-11-03T12:00:00Z',asOfMs:Date.parse('2026-11-03T11:00:00Z'),symbol:'BTCUSDT',paperOnly:true,diagnosticOnly:true,reservedHoldoutConsumed:false,
  coverage:{expectedClosedMinutes:60,publicationProvenMinutes:30},funnels:[{timeframe:'15m',rules:[{rule:'continuation',flowFiltered:{count:0,grossBps:null,netBps:null},evaluableOutcomeEvidence:{cohort:1}}]}]};
put('btc-prospective-diagnostics-v1','development-2026-11-03.json',diagnostic);
put('btc-prospective-diagnostics-v1','development-2026-11-03.json.receipt.json',{hash:require('node:crypto').createHash('sha256').update(JSON.stringify(diagnostic)).digest('hex')});
const diagnosticStatus=build().experiments.find(e=>e.name==='btc-prospective-diagnostics-v1');
assert.equal(diagnosticStatus.status,'saved development diagnostic');
assert.equal(diagnosticStatus.coverage.publicationProvenMinutes,30);
assert.equal(diagnosticStatus.exploratoryScreen.screened,0);
assert.equal(diagnosticStatus.exploratoryScreen.cells[0].metrics.grossBps,null);
put('btc-prospective-diagnostics-v1','development-2026-11-03.json.receipt.json',{hash:'bad'});
assert(build().warnings.some(w=>w.includes('diagnostic receipt/scope mismatch')));
const labName='btc-cost-structure-flow-lab-v1',labHash=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
const labPlan={symbol:'BTCUSDT',paperOnly:true},labSequence=['01-cost-structure','02-price-response','03-relative-pressure'];
put(labName,'plan.json',labPlan);put(labName,'plan.receipt.json',{hash:labHash(labPlan)});
const labStages=labSequence.map(()=>({paperOnly:true,symbol:'BTCUSDT',planHash:labHash(labPlan),reservedHoldoutConsumed:false,models:[]}));
labSequence.forEach((name,i)=>{put(labName,name+'.json',labStages[i]);put(labName,name+'.json.receipt.json',{hash:labHash(labStages[i])});});
const labReport={paperOnly:true,symbol:'BTCUSDT',planHash:labHash(labPlan),reservedHoldoutConsumed:false,sequence:labSequence,stageHashes:labStages.map(labHash),recommendations:{decision:'NO_NEW_STRATEGY_QUALIFIED'}};
put(labName,'report.json',labReport);put(labName,'report.json.receipt.json',{hash:labHash(labReport)});
assert.equal(build().experiments.find(e=>e.name===labName).progress.done,3);
assert.equal(build().experiments.find(e=>e.name===labName).review,'NO_NEW_STRATEGY_QUALIFIED');
put(labName,'02-price-response.json.receipt.json',{hash:'bad'});
assert.equal(build().experiments.find(e=>e.name===labName).status,'stage integrity review required');
assert(build().warnings.some(w=>w.includes('sequential stage receipt mismatch')));
const riskName='btc-risk-relative-room-v1', riskPlan={symbol:'BTCUSDT',paperOnly:true};
const riskReport={symbol:'BTCUSDT',paperOnly:true,reservedHoldoutConsumed:false,planHash:labHash(riskPlan),models:[{name:'Btc15mRiskRelativeRoomScreenV1',selected:{count:100,grossBps:1,netBps:-23},failures:['no_positive_double_cost_lower_bound'],eligibleForFreshProtocolReview:false}]};
put(riskName,'plan.json',riskPlan);put(riskName,'plan.receipt.json',{hash:labHash(riskPlan)});
put(riskName,'report.json',riskReport);put(riskName,'report.json.receipt.json',{hash:labHash(riskReport)});
const riskStatus=build().experiments.find(e=>e.name===riskName);
assert.equal(riskStatus.status,'complete');assert.equal(riskStatus.review,'NO_QUALIFYING_SCREEN');
assert.equal(riskStatus.exploratoryScreen.cells[0].metrics.netBps,-23);
assert.deepEqual(riskStatus.qualified,[]);
put(riskName,'report.json.receipt.json',{hash:'bad'});
assert.equal(build().experiments.find(e=>e.name===riskName).status,'integrity review required');
assert.equal(timestamp(0).utc, '1970-01-01T00:00:00.000Z');
assert.match(timestamp(now / 1000).local, /[+-]\d{2}:\d{2}$/);
assert.equal(Date.parse(timestamp(now / 1000).local), now);
console.log('research_status: discovery, partial/missing snapshots, scope, gates, bounded ledger, zero metrics and ISO timestamps passed.');
