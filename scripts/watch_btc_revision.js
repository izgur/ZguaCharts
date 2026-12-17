const fs=require('fs');
const path=require('path');
const {spawnSync}=require('child_process');
const {needsObservation}=require('./research_observer_guard');
const root=path.resolve(__dirname,'..');
const jobs=['1h','4h'].map(timeframe=>({timeframe,dir:path.join(root,`reports/research-campaigns/btc-${timeframe}-priceaction-v2`)}));
let stopping=false;process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
function run(job,command){const result=spawnSync(process.execPath,['cli/research_btc_protocol.js',command,'--dataset',job.dir],{cwd:path.join(job.dir,'engine'),stdio:'inherit',shell:false});if(result.error||result.status!==0)throw result.error||new Error(`${job.timeframe} ${command} failed (${result.status})`);}
function status(job,body){fs.writeFileSync(path.join(job.dir,'watch-status.json'),JSON.stringify({at:new Date().toISOString(),scope:`BTCUSDT ${job.timeframe} V2`,paperOnly:true,...body},null,2));}
async function main(){
  // Freeze both forward starts before the sequential historical calculations.
  for(const job of jobs)if(!fs.existsSync(path.join(job.dir,'research-observer.json')))run(job,'observe-start');
  while(!stopping){
    for(const job of jobs){
      if(stopping)break;
      try{
        if(!fs.existsSync(path.join(job.dir,'develop.started.json'))){status(job,{ok:true,phase:'development'});run(job,'develop');}
        if(!fs.existsSync(path.join(job.dir,'development.json')))throw new Error('Incomplete development; audit required, no automatic rerun.');
        if(!fs.existsSync(path.join(job.dir,'ablation.started.json'))){status(job,{ok:true,phase:'ablation'});run(job,'ablate');}
        if(!fs.existsSync(path.join(job.dir,'ablation.json')))throw new Error('Incomplete ablation; audit required.');
        if(needsObservation(job.dir,job.timeframe==='1h'?3600:14400))run(job,'observe-tick');
        const development=JSON.parse(fs.readFileSync(path.join(job.dir,'development.json')));
        status(job,{ok:true,phase:'forward-observation',developmentStatus:development.status,message:'No automatic reserved validation, holdout, live orders or promotion.'});
      }catch(error){console.error(new Date().toISOString(),error.stack);status(job,{ok:false,error:error.message});}
    }
    const summary={at:new Date().toISOString(),paperOnly:true,experiments:jobs.map(job=>({timeframe:job.timeframe,status:JSON.parse(fs.readFileSync(path.join(job.dir,'watch-status.json')))}))};
    fs.writeFileSync(path.join(root,'reports/research-campaigns/btc-revision-summary.json'),JSON.stringify(summary,null,2));
    for(let i=0;i<900&&!stopping;i++)await new Promise(resolve=>setTimeout(resolve,1000));
  }
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});
