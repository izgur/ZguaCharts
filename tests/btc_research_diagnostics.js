const assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {tradesSummary,flowAudit}=require('../scripts/btc_research_diagnostics');
(async()=>{
 const base=path.resolve('reports/ui-checks');fs.mkdirSync(base,{recursive:true});
 const dir=fs.mkdtempSync(path.join(base,'diagnostics-test-'));
 try{
  assert.equal(tradesSummary([]).diagnosis,'NO_COMPLETED_TRADES');
  const trade={entrySignalTime:1,entryFillTime:2,exitFillTime:3,grossPnl:5,feePaid:4,slippagePaid:2,netPnl:-1,exitReason:'stop'};
  const summary=tradesSummary([trade]);assert.equal(summary.diagnosis,'COSTS_ERASE_GROSS_EDGE');assert.equal(summary.costFlippedWinners,1);
  assert.throws(()=>tradesSummary([{...trade,netPnl:100}]),/accounting/);
  assert.throws(()=>tradesSummary([{...trade,entryFillTime:1}]),/chronology/);
  const row={source:'bybit',category:'spot',symbol:'BTCUSDT',minute:60000,partial:false,close:100,bookSamples:10,meanSpreadBps:2};
  fs.writeFileSync(path.join(dir,'bybit-spot-2026-10-29.jsonl'),[row,row,{...row,minute:180000},{...row,minute:240000,partial:true},{...row,symbol:'ETHUSDT',minute:300000},{type:'subscribed',symbol:'BTCUSDT',category:'spot'}].map(JSON.stringify).join('\n')+'\n');
  const audit=await flowAudit(dir,'spot');assert.equal(audit.minutes,2);assert.equal(audit.missingMinutes,1);assert.equal(audit.partial,1);assert.equal(audit.duplicates,1);assert.equal(audit.excludedOtherSymbols,1);assert.equal(audit.spreadMedianBps,2);assert.equal(audit.metadataEvents,1);assert.equal(audit.invalid,0);
  console.log('BTC diagnostics: costs, chronology, coverage gaps, partials and duplicates passed.');
 }finally{
  assert.equal(path.dirname(path.resolve(dir)),base);assert(path.basename(dir).startsWith('diagnostics-test-'));
  fs.rmSync(dir,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
