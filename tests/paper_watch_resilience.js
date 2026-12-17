const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm'),r=require('../cli/paper_watch_resilience');
async function scenario(code){
 const files=new Map(),logs=[],calls={a:0,b:0},root=path.resolve('virtual-paper-fixture'),config=path.join(root,'config/local/paper-candidates.json');
 files.set(config,JSON.stringify({candidates:[{id:'a',strategy:'RelativeStrengthV2',symbol:'BTCUSDT',timeframe:'1h'},{id:'b',strategy:'RelativeStrengthV2',symbol:'BTCUSDT',timeframe:'4h'}]}));
 const io={existsSync:()=>true,readFileSync:f=>{if(!files.has(f))throw Error('Fixture missing '+f);return files.get(f);},mkdirSync:()=>{},writeFileSync:(f,s)=>files.set(f,String(s)),renameSync:(a,b)=>{files.set(b,files.get(a));files.delete(a);},appendFileSync:(f,s)=>logs.push(JSON.parse(s))};
 await new Promise((resolve,reject)=>{vm.runInNewContext(fs.readFileSync(path.resolve('cli/paper_multi.js'),'utf8'),{
  require:n=>n==='fs'?io:n==='path'?path:n==='./args'?{parseArgs:()=>({_:'watch',iterations:3,'interval-minutes':.1})}:n==='./runtime'?{finishCli:()=>resolve()}:n==='./paper_watch_resilience'?{...r,retryNetwork:(task,o)=>r.retryNetwork(task,{...o,sleep:async()=>{}})}:n==='../core/paper'?{runPaperTick:async options=>{const id=path.basename(options.configPath).split('.')[0];calls[id]++;if(id==='a'&&calls.a<=(code==='ENOTFOUND'?4:1))throw Object.assign(Error('fixture'),{code});return {status:'processed',events:0,processedCandles:1,warnings:[]};}}:require(n),
  process:{argv:['node','paper_multi','watch'],cwd:()=>root,stderr:{write:()=>{}},stdout:{write:()=>{}}},Date,setTimeout:fn=>{queueMicrotask(fn);return 1;},Promise,console});});
 return {logs,calls,files};
}
(async()=>{
 assert(r.isTransient(Object.assign(Error('DNS'),{code:'ENOTFOUND'})));assert(r.isTransient(new Error('fetch failed',{cause:Object.assign(Error('timeout'),{code:'UND_ERR_CONNECT_TIMEOUT'})})));
 assert(r.isTransient({status:429}));assert(!r.isTransient({status:401}));assert(!r.isTransient(Object.assign(Error('disk'),{code:'EIO'})));assert(!r.isTransient(new SyntaxError('bad JSON')));
 assert(r.isTransient({bybitCode:10006}));assert(!r.isTransient({bybitCode:10003}));
 let attempts=0;const delays=[];const out=await r.retryNetwork(async()=>{if(++attempts<3)throw Object.assign(Error('network'),{code:'EAI_AGAIN'});return {ok:true};},{sleep:async ms=>delays.push(ms)});assert.equal(out.networkRetries,2);assert.deepEqual(delays,[5000,15000]);
 const transient=await scenario('ENOTFOUND');assert.equal(transient.logs.length,3);assert.equal(transient.calls.a,6);assert.equal(transient.calls.b,3);assert.equal(transient.logs[0].health.phase,'degraded');assert(transient.logs[0].health.continueWatching);assert.equal(transient.logs[1].health.phase,'healthy');
 const fatal=await scenario('EIO');assert.equal(fatal.logs.length,1);assert.equal(fatal.logs[0].health.phase,'failed');assert.equal(fatal.calls.a,1);
 assert(r.watchDecision([{ok:false,retryable:true}],2).attentionRequired);assert.equal(r.watchDecision([{ok:true}],5).consecutiveFailures,0);
 console.log('Paper watch resilience: bounded DNS retries, per-candidate isolation, next-iteration recovery, fatal fail-closed and health logging passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
