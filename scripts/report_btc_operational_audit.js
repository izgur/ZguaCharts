'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const finite = n => typeof n === 'number' && Number.isFinite(n);
function pressure(row) {
  const h = row.host;
  if (!h || !['cpuPercent','memoryAvailableBytes','memoryTotalBytes','diskQueue'].every(k => finite(h[k])) || h.memoryTotalBytes <= 0) return null;
  return h.cpuPercent >= 90 || h.memoryAvailableBytes / h.memoryTotalBytes < 0.1 || h.diskQueue >= 2;
}
function summarize(rows, manifest) {
  const start = Date.parse(manifest.startedAt), end = Date.parse(manifest.endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end-start > 86400000 || end > Date.parse('2026-12-30T23:00:00Z')) throw Error('Invalid interval');
  let previous = null;
  const receipts = new Map(), events = [], gaps = [], durations = [];
  for (const row of rows) {
    const at = Date.parse(row.at);
    if (row.symbol !== 'BTCUSDT' || row.localOnly !== true || !Number.isFinite(at) || at < start || at >= end || (previous && at <= Date.parse(previous.at))) throw Error('Invalid sample order/scope');
    if (previous && at - Date.parse(previous.at) > 90000) gaps.push({from:previous.at,to:row.at,seconds:(at-Date.parse(previous.at))/1000});
    if (finite(row.sampleDurationSeconds)) durations.push(row.sampleDurationSeconds);
    for (const [role, worker] of Object.entries(row.workers || {})) {
      if (worker.identity?.verified !== true) events.push({at:row.at,role,type:'unverified-or-unavailable-runtime',pressure:pressure(row)});
    }
    for (const [role, feed] of Object.entries(row.feeds || {})) {
      const prior = previous?.feeds?.[role];
      const statusTime = Date.parse(feed.at), messageTime = Date.parse(feed.lastMessageAt);
      if (feed.error || feed.missing || feed.attentionRequired === true || feed.connected === false || (Number.isFinite(statusTime) && (at-statusTime > (role==='paper'?600000:120000) || statusTime>at+5000)) || (Number.isFinite(messageTime) && at-messageTime > 60000)) events.push({at:row.at,role,type:'observed-feed-health-warning',pressure:pressure(row)});
      // Counter differences are meaningful only within the same worker identity.
      if (prior && feed.pid === prior.pid && finite(feed.reconnects) && finite(prior.reconnects) && feed.reconnects > prior.reconnects) events.push({at:row.at,role,type:'reconnect-counter-increase',count:feed.reconnects-prior.reconnects,pressure:pressure(row)});
      if (prior && feed.pid !== prior.pid) events.push({at:row.at,role,type:'worker-transition',pressure:pressure(row)});
    }
    const r = row.receipt;
    if (r && finite(r.minute) && finite(r.availableAt) && r.minute >= start && r.minute+60000 <= r.availableAt && r.availableAt <= at && /^[a-f0-9]{64}$/.test(r.recordHash)) {
      const key = `${r.minute}:${r.recordHash}`;
      if (!receipts.has(key)) receipts.set(key,{minute:r.minute,delaySeconds:(r.availableAt-r.minute-60000)/1000,observedAt:row.at,pressure:pressure(row)});
    }
    previous = row;
  }
  const delays = [...receipts.values()], late = delays.filter(r=>r.delaySeconds>30);
  const quantile = (values,p) => values.length ? [...values].sort((a,b)=>a-b)[Math.ceil(p*values.length)-1] : null;
  const known = rows.filter(r=>pressure(r)!==null), pressured = known.filter(r=>pressure(r));
  const issues = events.filter(e=>e.type!=='worker-transition');
  const paired = issues.filter(e=>e.pressure!==null), concurrent = paired.filter(e=>e.pressure);
  return {version:1,symbol:'BTCUSDT',paperOnly:true,localOnly:true,startedAt:manifest.startedAt,endsAt:manifest.endsAt,sampleCount:rows.length,
    expectedScheduledSamples:Math.ceil((end-start)/60000),observedSpanHours:rows.length>1?(Date.parse(rows.at(-1).at)-Date.parse(rows[0].at))/3600000:0,
    missingObservationIntervals:gaps,hostCounterSamples:known.length,resourcePressureSamples:pressured.length,
    receiptObservations:delays.length,receiptDelayMedianSeconds:quantile(delays.map(r=>r.delaySeconds),0.5),receiptDelayP95Seconds:quantile(delays.map(r=>r.delaySeconds),0.95),lateReceiptObservations:late.length,
    lateReceiptObservedAlongsidePressure:late.filter(r=>r.pressure).length,healthAndReconnectEvents:events,
    warningEventsWithHostCounters:paired.length,warningEventsAlongsidePressure:concurrent.length,
    sampleDurationP95Seconds:quantile(durations,0.95),
    conclusion:concurrent.length||late.some(r=>r.pressure)?'Observed timing co-occurrence with resource pressure; cause unproven.':'Inconclusive: no resource-pressure cause demonstrated.',
    limitations:['One-minute polling misses short stalls and intermediate receipts; no raw trade completeness claim.','Receipt tail values are observed publication metadata, not verified original-record hashes.','Host counters aggregate the machine/all physical disks, not just collectors. Pressure flags (CPU >=90%, free RAM <10%, disk queue >=2) are descriptive, hardware-dependent, not research gates.','Process CPU is a polling-interval delta normalized to host capacity; direct children are observations, not saved worker identities.','Reconnect/status counters may be delayed; worker transitions are not failures. Publication delay is not measured network latency.','Co-occurrence is not causation; no strategy scoring, new fees, fills, missing-trade reconstruction, worker changes or holdout access.']};
}
function run(session) {
  if (!/^\d{8}T\d{6}Z$/.test(session || '')) throw Error('Explicit valid session required');
  const root = path.resolve(__dirname,'..'), dir = path.join(root,'reports/research-campaigns/btc-operational-audit-v1',session);
  const manifestBytes=fs.readFileSync(path.join(dir,'manifest.json')), manifest=JSON.parse(manifestBytes);
  if (manifest.localOnly!==true || manifest.paperOnly!==true || manifest.symbol!=='BTCUSDT') throw Error('Invalid manifest scope');
  if (Date.now()<Date.parse(manifest.endsAt)) throw Error('Audit is still observing; final report not yet eligible');
  for (const [key,file] of [['sampler','watch-btc-operational-audit.ps1'],['reporter','report_btc_operational_audit.js']]) if(hash(fs.readFileSync(path.join(__dirname,file)))!==manifest.sources[key]) throw Error('Source receipt mismatch');
  const inputFile=path.join(dir,'samples.jsonl'); if(fs.statSync(inputFile).size>33554432) throw Error('Sample cap exceeded');
  const bytes=fs.readFileSync(inputFile), lines=bytes.toString('utf8');
  if(!lines.endsWith('\n')) throw Error('Incomplete final sample; audit required');
  const rows=lines.trim().split('\n').map(line=>JSON.parse(line)); if(rows.length>1441) throw Error('Sample count cap exceeded');
  const report=summarize(rows,manifest), result=JSON.stringify(report,null,2)+'\n';
  const receipt=JSON.stringify({manifestHash:hash(manifestBytes),inputHash:hash(bytes),resultHash:hash(result),sources:manifest.sources},null,2)+'\n';
  const resultFile=path.join(dir,'report.json'), receiptFile=path.join(dir,'report.receipt.json');
  if(fs.existsSync(resultFile)||fs.existsSync(receiptFile)) {
    if(!fs.existsSync(resultFile)||!fs.existsSync(receiptFile)||fs.readFileSync(resultFile,'utf8')!==result||fs.readFileSync(receiptFile,'utf8')!==receipt) throw Error('Existing result incomplete/different; preserve and audit');
  } else {
    fs.writeFileSync(resultFile,result,{flag:'wx'}); fs.writeFileSync(receiptFile,receipt,{flag:'wx'});
  }
  console.log(JSON.stringify({session,samples:rows.length,conclusion:report.conclusion}));
}
if(require.main===module)run(process.argv[2]);
module.exports={summarize,pressure};
