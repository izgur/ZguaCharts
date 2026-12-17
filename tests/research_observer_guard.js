const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {lastRecord,needsObservation}=require('../scripts/research_observer_guard');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'btc-observer-guard-'));
try{
 const file=path.join(dir,'research-observer-ledger.jsonl');
 assert.equal(lastRecord(file),null);
 fs.writeFileSync(path.join(dir,'research-observer.json'),JSON.stringify({start:900}));
 assert.equal(needsObservation(dir,900,900000),false);
 assert.equal(needsObservation(dir,900,1800000),true);
 fs.writeFileSync(path.join(dir,'observer-1800.started.json'),'{}');
 assert.throws(()=>needsObservation(dir,900,1800000),/audit required/);
 fs.writeFileSync(file,JSON.stringify({to:900,padding:'x'.repeat(100000)})+'\n'+JSON.stringify({to:1800})+'\n');
 assert.equal(needsObservation(dir,900,1800000),false);
 assert.equal(needsObservation(dir,900,2700000),true);
 fs.appendFileSync(file,'{"to":');assert.throws(()=>lastRecord(file));
 console.log('Observer guard: skip completed, allow new, reject incomplete, bounded tail passed.');
}finally{assert.equal(path.dirname(path.resolve(dir)),path.resolve(os.tmpdir()));assert(path.basename(dir).startsWith('btc-observer-guard-'));fs.rmSync(dir,{recursive:true,force:true});}
