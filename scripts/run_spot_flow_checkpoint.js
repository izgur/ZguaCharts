const fs=require('fs'),path=require('path'),crypto=require('crypto'),runner=require('./btc_spot_flow_reassess');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function validateHistory(names,read,now=Date.now()){
 const reports=names.filter(n=>/^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();let previous=-Infinity;
 for(const n of names.filter(n=>/^\d{4}-\d{2}-\d{2}\.started\.json$/.test(n)))if(!names.includes(n.replace('.started.json','.json')))throw Error('Interrupted checkpoint requires audit: '+n);
 for(const name of reports){
  const r=read(name),date=name.slice(0,10),input=read(date+'-input.json'),receipt=read(date+'-input.receipt.json');
  if(r.symbol!=='BTCUSDT'||r.paperOnly!==true||r.strategyExperimentStarted!==false||r.reservedHoldoutConsumed!==false)throw Error('Checkpoint scope changed: '+name);
  if(hash(input)!==receipt.hash||r.inputHash!==receipt.hash||r.data.asOfMs!==input.asOfMs)throw Error('Checkpoint snapshot receipt mismatch: '+name);
  if(!Number.isFinite(r.data.asOfMs)||r.data.asOfMs>now||new Date(r.data.asOfMs).toISOString().slice(0,10)!==date)throw Error('Checkpoint time mismatch: '+name);
  const count=r.publication.counts.acceptedMinutes;if(!Number.isSafeInteger(count)||count<previous)throw Error('Checkpoint evidence count regressed: '+name);previous=count;
 }
 return reports.length;
}
async function main(){
 const dir=runner.DIR,plan=runner.prepare();runner.verify(plan);
 const file=path.join(dir,'checkpoint-guard.receipt.json'),current=hash(fs.readFileSync(__filename,'utf8'));
 if(fs.existsSync(file)){if(JSON.parse(fs.readFileSync(file)).sourceHash!==current)throw Error('Checkpoint guard changed; review before continuing');}
 else fs.writeFileSync(file,JSON.stringify({sourceHash:current,at:new Date().toISOString()},null,2),{flag:'wx'});
 const folder=path.join(dir,'checkpoints');validateHistory(fs.readdirSync(folder),name=>JSON.parse(fs.readFileSync(path.join(folder,name))));
 await runner.main();
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});module.exports={validateHistory,main};
