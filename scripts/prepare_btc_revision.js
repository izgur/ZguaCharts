const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
function prepare(timeframe){
  if(!['1h','4h'].includes(timeframe))throw new Error('BTCUSDT 1h/4h only.');
  const parent=path.join(ROOT,`reports/research-campaigns/btc-${timeframe}-priceaction-v1`),dir=path.join(ROOT,`reports/research-campaigns/btc-${timeframe}-priceaction-v2`);
  if(fs.existsSync(dir))throw new Error('Never overwrite an experiment.');
  for(const stage of ['validation','holdout'])if(fs.existsSync(path.join(parent,stage+'.started.json')))throw new Error('Parent reserved data consumed.');
  const old=process.cwd();process.chdir(path.join(parent,'engine'));
  let previous;
  try{previous=require(path.join(parent,'engine/cli/research_btc_protocol')).loadDataset(parent);}finally{process.chdir(old);}
  const engine=path.join(dir,'engine');fs.mkdirSync(dir,{recursive:true});fs.cpSync(path.join(parent,'engine'),engine,{recursive:true});
  fs.copyFileSync(path.join(engine,'core/strategies/btc15m.js'),path.join(engine,'core/strategies/btc15m-base.js'));
  fs.copyFileSync(path.join(ROOT,'scripts/btc_revision_rules.js'),path.join(engine,'core/strategies/btcRevision.js'));
  fs.writeFileSync(path.join(engine,'core/strategies/btc15m.js'),`module.exports=require('./btcRevision').create(require('./btc15m-base'),'${timeframe}');\n`);
  const protocolFile=path.join(engine,'core/research/btcProtocol.js');
  let source=fs.readFileSync(protocolFile,'utf8');
  if(!source.includes('priceaction-v1'))throw new Error('Unexpected parent protocol.');
  source=source.replace('priceaction-v1','priceaction-v2');fs.writeFileSync(protocolFile,source);
  const p=require(path.join(engine,'core/research/btcProtocol')),cli=require(path.join(engine,'cli/research_btc_protocol'));
  process.chdir(engine);
  try{
    const snapshot=p.freeze(previous.execution,previous.venue,{from:previous.manifest.from,to:previous.manifest.to,asOf:previous.manifest.asOf,codeHash:cli.codeHash()});
    snapshot.manifest.parent={directory:parent,manifestHash:p.hash(previous.manifest),reason:'Development audit informed narrow confirmation-window and exit hypotheses. Shared historical data is not independent evidence.'};
    p.writeOnce(path.join(dir,'dataset.json'),snapshot);
    const hypothesis={scope:`BTCUSDT ${timeframe} spot only`,createdAt:new Date().toISOString(),candidates:p.candidates(),
      rationale:'Compare original versus longer setup recency, crossed with original versus profit-and-EMA20-confirmed divergence exit. Volume/context/candle filters retained.',
      unchanged:['5m execution','modeled costs','risk limits','minimum sample sizes','reserved periods'],multipleTestingWarning:'24 new configurations plus all prior trials; no in-sample promotion',paperOnly:true};
    p.writeOnce(path.join(dir,'hypotheses.json'),hypothesis);
    fs.writeFileSync(path.join(engine,'engine-receipt.json'),JSON.stringify({timeframe,codeHash:cli.codeHash(),parent:path.join(parent,'engine'),adapter:'scripts/btc_revision_rules.js',paperOnly:true},null,2));
    console.log(JSON.stringify({timeframe,directory:dir,candidates:p.candidates().length,codeHash:cli.codeHash()}));
  }finally{process.chdir(old);}
  return dir;
}
if(require.main===module)prepare(process.argv[2]);
module.exports={prepare};
