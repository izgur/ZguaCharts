const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),crypto=require('crypto');
const {appendPublished}=require('../scripts/spot_flow_publication');
const root=path.resolve('reports/ui-checks');fs.mkdirSync(root,{recursive:true});const dir=fs.mkdtempSync(path.join(root,'publication-test-'));
try{
 const row={type:'minute',symbol:'BTCUSDT',source:'bybit',category:'spot',minute:60000,close:100};
 appendPublished(dir,row,()=>{assert(fs.existsSync(path.join(dir,'bybit-spot-1970-01-01.jsonl')));return 135000;});
 const receipt=JSON.parse(fs.readFileSync(path.join(dir,'availability-1970-01-01.jsonl'),'utf8'));
 assert.equal(receipt.availableAt,135000);assert.equal(receipt.recordHash,crypto.createHash('sha256').update(JSON.stringify(row)).digest('hex'));
 assert.throws(()=>appendPublished(dir,{...row,symbol:'ETHUSDT'}),/BTCUSDT/);
 console.log('Spot publication receipt is written after aggregate availability and matches its exact hash.');
}finally{assert.equal(path.dirname(path.resolve(dir)),root);assert(path.basename(dir).startsWith('publication-test-'));fs.rmSync(dir,{recursive:true,force:true});}
