const fs=require('fs');
const path=require('path');
const {spawnSync}=require('child_process');
const {needsObservation}=require('./research_observer_guard');
const root=path.resolve(__dirname,'..');
const jobs=['1h','4h'].map(timeframe=>({timeframe,dir:path.join(root,`reports/research-campaigns/btc-${timeframe}-priceaction-v1`)}));
let stopping=false;
process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
function run(job,command){
  const result=spawnSync(process.execPath,['cli/research_btc_protocol.js',command,'--dataset',job.dir],{cwd:path.join(job.dir,'engine'),stdio:'inherit',shell:false});
  if(result.error||result.status!==0)throw result.error||new Error(`${job.timeframe} ${command} exited ${result.status}`);
}
async function main(){
  while(!stopping){
    for(const job of jobs){
      if(stopping)break;
      try{
        if(!fs.existsSync(path.join(job.dir,'research-observer.json')))run(job,'observe-start');
        if(!fs.existsSync(path.join(job.dir,'develop.started.json')))run(job,'develop');
        if(fs.existsSync(path.join(job.dir,'develop.started.json'))&&!fs.existsSync(path.join(job.dir,'development.json')))throw new Error('Development interrupted; explicit audit/new experiment required.');
        if(!fs.existsSync(path.join(job.dir,'ablation.started.json')))run(job,'ablate');
        if(!fs.existsSync(path.join(job.dir,'ablation.json')))throw new Error('Ablation interrupted; explicit audit required.');
        if(needsObservation(job.dir,job.timeframe==='1h'?3600:14400))run(job,'observe-tick');
        fs.writeFileSync(path.join(job.dir,'watch-status.json'),JSON.stringify({at:new Date().toISOString(),ok:true,scope:`BTCUSDT ${job.timeframe}`,paperOnly:true,message:'Frozen hypotheses; no automatic validation, holdout or live promotion.'},null,2));
      }catch(error){
        console.error(new Date().toISOString(),error.stack);
        fs.writeFileSync(path.join(job.dir,'watch-status.json'),JSON.stringify({at:new Date().toISOString(),ok:false,error:error.message,paperOnly:true},null,2));
      }
    }
    for(let i=0;i<900&&!stopping;i++)await new Promise(resolve=>setTimeout(resolve,1000));
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
