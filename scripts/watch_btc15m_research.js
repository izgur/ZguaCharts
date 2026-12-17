const fs=require('fs');
const path=require('path');
const {spawnSync}=require('child_process');
const {needsObservation}=require('./research_observer_guard');
const dataset=path.resolve(process.argv[2]||'reports/research-campaigns/btc15m-priceaction-v2');
const interval=Number(process.argv[3]||900);
if(!Number.isFinite(interval)||interval<60)throw new Error('Watch interval must be at least 60 seconds.');
let stopping=false;
process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
function run(command){
  const result=spawnSync(process.execPath,['cli/research_btc_protocol.js',command,'--dataset',dataset],{stdio:'inherit',shell:false});
  if(result.error||result.status!==0)throw result.error||new Error(`${command} exited ${result.status}`);
}
async function main(){
  while(!stopping) {
    try {
      if(!fs.existsSync(path.join(dataset,'research-observer.json')))run('observe-start');
      if(!fs.existsSync(path.join(dataset,'develop.started.json')))run('develop');
      if(fs.existsSync(path.join(dataset,'development.json'))&&!fs.existsSync(path.join(dataset,'ablation.started.json')))run('ablate');
      if(needsObservation(dataset,900))run('observe-tick');
      fs.writeFileSync(path.join(dataset,'watch-status.json'),JSON.stringify({at:new Date().toISOString(),ok:true,
        paperOnly:true,scope:'BTCUSDT 15m',message:'Frozen hypotheses; validation/holdout require eligibility and explicit stage execution.'},null,2));
    } catch(error){
      process.stderr.write(`${new Date().toISOString()} ${error.stack}\n`);
      fs.writeFileSync(path.join(dataset,'watch-status.json'),JSON.stringify({at:new Date().toISOString(),ok:false,error:error.message,paperOnly:true},null,2));
    }
    for(let elapsed=0;elapsed<interval&&!stopping;elapsed++)await new Promise(resolve=>setTimeout(resolve,1000));
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
