const fs = require('fs'), path = require('path'), crypto = require('crypto');
const p = require('./btc_event_flow_protocol_v1');
const { contribution, DENSE_OFFSETS } = require('./btc_event_flow_measurement_v1');
function main() {
  if (process.argv.length > 2) throw Error('No arguments accepted');
  const plan = p.readPlan(); p.verify(plan); const now = Date.now();
  if (now >= plan.developmentEnd) throw Error('Measurement diagnostics sealed; no reserved-period preview');
  const date = new Date(now).toISOString().slice(0, 10), file = path.join(p.DATA, date + '.jsonl');
  if (!fs.existsSync(file)) { console.log(JSON.stringify({ phase:'waiting-for-measurements' })); return; }
  if (fs.statSync(file).size > 64 * 1024 * 1024) throw Error('Event journal read cap exceeded');
  const text = fs.readFileSync(file, 'utf8'), lines = text.slice(0, text.lastIndexOf('\n')+1).split('\n').filter(Boolean), rows = lines.map(JSON.parse);
  if (rows.some(r => r.protocolHash !== p.hash(plan) || r.symbol !== 'BTCUSDT' || r.paperOnly !== true || r.market !== 'spot')) throw Error('Event journal scope mismatch');
  const minutes = rows.filter(r=>r.type==='minute'), quotes = rows.filter(r=>r.type==='dense-quote'), unique = new Set();
  for (const q of quotes) {
    const key=q.anchor+':'+q.requestedOffsetMs;
    if(unique.has(key)||!DENSE_OFFSETS.includes(q.requestedOffsetMs)||q.schedulerDelayMs<0||q.schedulerDelayMs>75||q.at!==q.anchor+q.actualOffsetMs||q.actualOffsetMs!==q.requestedOffsetMs+q.schedulerDelayMs||q.receivedAt>q.at||q.at-q.receivedAt>1000)throw Error('Invalid/duplicate dense sample');
    unique.add(key);
  }
  let exampleMismatches=0;
  for(const r of minutes)for(const e of r.examples||[])if(Math.abs(contribution(e.previous,e.next)-e.contribution)>1e-12)exampleMismatches++;
  const input=p.loadInput(plan,{start:Date.parse(date+'T00:00:00Z'),end:now},now);
  const anchors=new Map();for(const q of quotes){if(!anchors.has(q.anchor))anchors.set(q.anchor,new Map());anchors.get(q.anchor).set(q.requestedOffsetMs,q);}
  const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
  const offsets=DENSE_OFFSETS.map(offset=>{
    const eligible=quotes.filter(q=>q.requestedOffsetMs===offset), changes=[];
    for(const samples of anchors.values()){
      const first=samples.get(0),later=samples.get(offset);if(!first||!later)continue;
      const a=first.sweeps.find(s=>s.quoteNotional===1000)?.buy,b=later.sweeps.find(s=>s.quoteNotional===1000)?.buy;
      if(a?.complete&&b?.complete)changes.push((b.vwap/a.vwap-1)*10000);
    }
    const sweeps=eligible.flatMap(q=>q.sweeps.filter(s=>s.quoteNotional===1000&&s.costViews));
    return {requestedOffsetMs:offset,samples:eligible.length,pairedBuyQuoteChanges:changes.length,meanBuyVwapChangeBps:mean(changes),
      grossSameBookBps:mean(sweeps.map(s=>s.costViews.grossNoFeeBps)),assumedBybitSpotFeeNetBps:mean(sweeps.map(s=>s.costViews.assumedBybitSpotFeeNetBps)),assumedEuSpotFeeNetBps:mean(sweeps.map(s=>s.costViews.assumedEuSpotFeeNetBps))};
  });
  const report={at:new Date(now).toISOString(),symbol:'BTCUSDT',market:'spot',paperOnly:true,diagnosticOnly:true,reservedHoldoutConsumed:false,protocolHash:p.hash(plan),sourceHash:p.hash(fs.readFileSync(__filename,'utf8')),
    journalHash:crypto.createHash('sha256').update(lines.join('\n')+'\n').digest('hex'),minuteRows:minutes.length,completePublishedMinutes:input.rows.length,partialOrUnprovenMinutes:minutes.length-input.rows.length,exampleMismatches,denseQuotes:quotes.length,anchors:anchors.size,completeSixOffsetBursts:[...anchors.values()].filter(s=>s.size===6).length,offsets,
    note:'Quality only, not strategy outcome scoring. Quote changes use predetermined receiver-clock offsets, not measured execution/network latency. Same-book gross includes visible depth; assumed global spot fees 0.1%/side, EU0.25%. No extra slippage added; actual fees unverified. Limited examples do not replay the full feed.'};
  const dir=path.join(p.DIR,'measurement-quality');fs.mkdirSync(dir,{recursive:true});const out=path.join(dir,new Date(now).toISOString().replace(/[:.]/g,'-')+'.json');
  fs.writeFileSync(out,JSON.stringify(report,null,2),{flag:'wx'});fs.writeFileSync(out+'.receipt.json',JSON.stringify({hash:p.hash(report)}),{flag:'wx'});
  console.log(JSON.stringify({file:out,minuteRows:report.minuteRows,completePublishedMinutes:report.completePublishedMinutes,exampleMismatches,denseQuotes:report.denseQuotes,completeSixOffsetBursts:report.completeSixOffsetBursts,offsets}));
}
if(require.main===module){try{main();}catch(e){console.error(e.stack);process.exitCode=1;}}
module.exports={main};
