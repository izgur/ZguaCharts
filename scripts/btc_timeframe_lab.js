const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const ROOT=path.resolve(__dirname,'..');
const SETTINGS={
  '1h':{seconds:3600,warmup:400,context:14400,contextBars:4},
  '4h':{seconds:14400,warmup:600,context:86400,contextBars:6}
};
function replace(source,from,to){
  if(!source.includes(from))throw new Error('Engine source changed; review adapter: '+from);
  return source.split(from).join(to);
}
// Build independent, code-pinned engines rather than invalidating the active 15m experiment.
function buildEngine(destination,timeframe){
  const s=SETTINGS[timeframe];if(!s)throw new Error('Only BTCUSDT 1h and 4h are supported.');
  if(fs.existsSync(destination))throw new Error('Engine snapshot already exists; never overwrite.');
  fs.mkdirSync(destination,{recursive:true});
  fs.cpSync(path.join(ROOT,'core'),path.join(destination,'core'),{recursive:true});
  fs.mkdirSync(path.join(destination,'cli'));
  fs.copyFileSync(path.join(ROOT,'cli/research_btc_protocol.js'),path.join(destination,'cli/research_btc_protocol.js'));
  const edit=(file,adapt)=>{const full=path.join(destination,file);fs.writeFileSync(full,adapt(fs.readFileSync(full,'utf8')));};
  edit('core/strategies/btc15m.js',text=>{
    text=replace(text,'Btc15m','Btc'+timeframe);
    text=replace(text,'BTC 15m','BTC '+timeframe);
    text=replace(text,'Math.floor(bar.time/3600)*3600',`Math.floor(bar.time/${s.context})*${s.context}`);
    text=replace(text,'activeHour.count===4',`activeHour.count===${s.contextBars}`);
    text=replace(text,'closedHour.time+3600',`closedHour.time+${s.context}`);
    text=replace(text,'i<400',`i<${s.warmup}`);
    return replace(text,'Only a complete hour may become context; no unfinished-hour close leaks.',`Only a complete ${s.context/3600}h context candle may enter the signal frame.`);
  });
  edit('core/strategies/index.js',text=>replace(text,"intendedTimeframe:'15m'",`intendedTimeframe:'${timeframe}'`));
  edit('core/backtest/regimeTrend.js',text=>replace(replace(replace(text,"options.interval !== '15m'",`options.interval !== '${timeframe}'`),'BTCUSDT 15m',`BTCUSDT ${timeframe}`),'BTC 15m',`BTC ${timeframe}`));
  edit('core/research/btcProtocol.js',text=>{
    text=replace(text,"const VERSION = 'btc-spot-v1';",`const VERSION = 'btc-spot-${timeframe}-priceaction-v1';`);
    text=replace(text,'400 * 900',`${s.warmup} * ${s.seconds}`);
    text=text.replace(/\b900\b/g,String(s.seconds));
    return replace(text,'15m',timeframe).replace(`require('../strategies/btc${timeframe}')`,"require('../strategies/btc15m')");
  });
  edit('cli/research_btc_protocol.js',text=>{
    text=text.replace(/\b900000\b/g,String(s.seconds*1000)).replace(/\b900\b/g,String(s.seconds));
    text=replace(text,"download('15',from,to)",`download('${s.seconds/60}',from,to)`);
    return replace(text,'15m',timeframe);
  });
  const files=[];
  const visit=dir=>{for(const name of fs.readdirSync(dir).sort()){const file=path.join(dir,name);if(fs.statSync(file).isDirectory())visit(file);else files.push({file:path.relative(destination,file).replace(/\\/g,'/'),sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')});}};
  visit(destination);
  fs.writeFileSync(path.join(destination,'engine-receipt.json'),JSON.stringify({timeframe,...s,createdAt:new Date().toISOString(),files,paperOnly:true},null,2));
}
async function prepare(timeframe,parent,directory){
  const s=SETTINGS[timeframe];if(!s)throw new Error('Unsupported timeframe.');
  parent=path.resolve(parent);directory=path.resolve(directory);
  if(fs.existsSync(directory))throw new Error('Experiment directory exists.');
  for(const stage of ['validation','holdout'])if(fs.existsSync(path.join(parent,stage+'.started.json')))throw new Error('Parent reserved period already consumed.');
  const original=require('../core/research/btcProtocol');
  const previous=JSON.parse(fs.readFileSync(path.join(parent,'dataset.json')));original.verify(previous);
  const warmup=s.seconds*s.warmup;
  const from=Math.floor((previous.manifest.windows.developmentStart-warmup)/86400)*86400;
  const to=previous.manifest.to;
  if(from%s.seconds||to%s.seconds)throw new Error('Signal boundaries are not aligned.');
  buildEngine(path.join(directory,'engine'),timeframe);
  const engine=path.join(directory,'engine'),cli=require(path.join(engine,'cli/research_btc_protocol'));
  const protocol=require(path.join(engine,'core/research/btcProtocol'));
  const oldCwd=process.cwd();process.chdir(engine);
  try{
    const extra=from<previous.manifest.from?await cli.download('5',from,previous.manifest.from):[];
    const lower=[...extra,...previous.execution.filter(b=>b.time>=from)];
    const venue=await cli.download(String(s.seconds/60),from,to);
    const snapshot=protocol.freeze(lower,venue,{from,to,asOf:Math.floor(Date.now()/1000),codeHash:cli.codeHash()});
    snapshot.manifest.parent={directory:parent,manifestHash:original.hash(previous.manifest),reason:`Predeclared ${timeframe} transfer, not a fresh independent market sample; reserved periods remain unopened.`};
    protocol.writeOnce(path.join(directory,'dataset.json'),snapshot);
    protocol.writeOnce(path.join(directory,'hypotheses.json'),{candidates:protocol.candidates(),scope:`BTCUSDT ${timeframe}`,contextSeconds:s.context,
      method:'Same bar-based signal rules and ATR risk settings; closed higher-timeframe context; UTC daily VWAP retained. No optimization to reserved periods.',
      validation:'unvalidated; testing multiple timeframes increases selection bias',paperOnly:true});
    console.log(JSON.stringify({status:'FROZEN',timeframe,candidates:protocol.candidates().length,coverage:snapshot.manifest.coverage,windows:snapshot.manifest.windows}));
  }finally{process.chdir(oldCwd);}
}
if(require.main===module){const [timeframe,parent,directory]=process.argv.slice(2);prepare(timeframe,parent,directory).catch(error=>{console.error(error.stack);process.exitCode=1;});}
module.exports={buildEngine,SETTINGS,prepare};
