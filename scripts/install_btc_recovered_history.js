const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const {DIR,FROM,TO,digest,inspect}=require('./diagnose_btc_history');
const ROOT=path.resolve(__dirname,'..'),STUDY=path.join(ROOT,'reports/research-campaigns/btc-fixed-history-v1');
function main(){
  const diagnosis=JSON.parse(fs.readFileSync(path.join(DIR,'diagnosis.json'))),bars=JSON.parse(fs.readFileSync(path.join(DIR,'bars.json'))),receipt=JSON.parse(fs.readFileSync(path.join(DIR,'bars.receipt.json')));
  if(digest(bars)!==receipt.hash||receipt.from!==FROM||receipt.to!==TO)throw new Error('Recovery data receipt mismatch.');
  const coverage=inspect(bars,FROM,TO);if(coverage.missing||coverage.invalid.length||coverage.duplicates.length)throw new Error('Recovery remains incomplete; do not install.');
  const plan=JSON.parse(fs.readFileSync(path.join(STUDY,'plan.json')));
  const actual=crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,'scripts/btc_fixed_study.js'))).digest('hex');
  if(plan.runnerHash!==actual||plan.from!==Date.UTC(2022,0,1)/1000||plan.symbol!=='BTCUSDT'||plan.source!=='bybit_spot')throw new Error('Frozen study changed.');
  const parent=path.join(ROOT,'reports/research-campaigns/btc-4h-priceaction-v2'),engine=path.join(parent,'engine');
  const cli=require(path.join(engine,'cli/research_btc_protocol')),p=require(path.join(engine,'core/research/btcProtocol'));
  const old=process.cwd();process.chdir(engine);let previous;try{previous=cli.loadDataset(parent);}finally{process.chdir(old);}
  if(previous.manifest.from!==TO)throw new Error('Parent/recovery boundary mismatch.');
  const to=previous.manifest.windows.validationStart,execution=[...bars,...previous.execution.filter(b=>b.time<to)];p.validateBars(execution,300,FROM,to);
  const file=path.join(STUDY,'execution.json');if(fs.existsSync(file))throw new Error('Execution snapshot exists; do not overwrite.');
  fs.writeFileSync(file,JSON.stringify(execution),{flag:'wx'});
  fs.writeFileSync(path.join(STUDY,'execution.receipt.json'),JSON.stringify({hash:digest(execution),from:FROM,to,bars:execution.length}),{flag:'wx'});
  fs.writeFileSync(path.join(STUDY,'recovery-provenance.json'),JSON.stringify({at:new Date().toISOString(),diagnosis:DIR,diagnosisHash:digest(diagnosis),recoveredBars:diagnosis.recovered,
    originalMissing:diagnosis.initial.missing,finalMissing:coverage.missing,method:'Native Bybit spot 5m re-query or complete same-market 1m aggregation only; native 1h/4h agreement remains mandatory.',
    immutablePlanHash:digest(plan),paperOnly:true},null,2),{flag:'wx'});
  console.log(JSON.stringify({installed:true,bars:execution.length,recovered:diagnosis.recovered,missing:0,unchangedFrozenPlan:true}));
}
if(require.main===module)main();
