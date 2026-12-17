const fs=require('fs');
const path=require('path');
const {spawnSync}=require('child_process');
const ROOT=path.resolve(__dirname,'..'),dir=path.join(ROOT,'reports/research-campaigns/btc-fixed-history-v1');
fs.mkdirSync(dir,{recursive:true});
const update=body=>fs.writeFileSync(path.join(dir,'worker-status.json'),JSON.stringify({at:new Date().toISOString(),paperOnly:true,...body},null,2));
function run(...args){const r=spawnSync(process.execPath,['scripts/btc_fixed_study.js',...args],{cwd:ROOT,stdio:'inherit',shell:false});if(r.error||r.status!==0)throw r.error||new Error(`${args.join(' ')} exited ${r.status}`);}
async function main(){
  while(true){
    try{
      update({ok:true,phase:'preparing-history'});run('prepare');
      for(const timeframe of ['1h','4h']){update({ok:true,phase:'evaluating',timeframe});run('run',timeframe);}
      const reports=['1h','4h'].map(timeframe=>{const r=JSON.parse(fs.readFileSync(path.join(dir,timeframe,'report.json'))),receipt=JSON.parse(fs.readFileSync(path.join(dir,timeframe,'report.receipt.json')));
        if(require('./btc_fixed_study').hash(r)!==receipt.hash)throw new Error('Report receipt mismatch.');
        return {timeframe,from:r.from,to:r.to,configurations:r.results.length,results:r.results.map(x=>({id:x.id,summary:x.summary,continuous:x.continuous,gate:x.gate,positiveWindows:x.positiveWindows,activeWindows:x.activeWindows}))};});
      fs.writeFileSync(path.join(dir,'summary.json'),JSON.stringify({at:new Date().toISOString(),reports,note:'Exploratory fixed-configuration comparison, no automatic selection, reserved evaluation or promotion.',paperOnly:true},null,2));
      update({ok:true,phase:'complete',message:'Saved reports. Existing forward-observation workers continue separately.'});return;
    }catch(error){console.error(new Date().toISOString(),error.stack);update({ok:false,phase:'retry-in-15-minutes',error:error.message});await new Promise(r=>setTimeout(r,900000));}
  }
}
main().catch(error=>{update({ok:false,error:error.stack});process.exitCode=1;});
