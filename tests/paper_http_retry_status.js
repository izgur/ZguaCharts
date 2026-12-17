const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),{isTransient}=require('../cli/paper_watch_resilience');
const ctx={module:{exports:{}},require:n=>n==='../utils/logger'?{info:()=>{}}:require(n),process:{cwd:()=>process.cwd()},console,URL,setTimeout,Buffer};
vm.runInNewContext(fs.readFileSync(path.resolve('core/data/index.js'),'utf8')+'\nhttpGetJson=()=>Promise.resolve({statusCode:503});module.exports.testRequest=requestBybitKline;',ctx);
ctx.module.exports.testRequest('BTCUSDT','1h',undefined,4).then(()=>{throw Error('503 exhaustion should reject');}).catch(e=>{assert.equal(e.statusCode,503);assert(isTransient(e));
 vm.runInNewContext("httpGetJson=()=>Promise.resolve({statusCode:200,body:{retCode:10006}});",ctx);
 return assert.rejects(ctx.module.exports.testRequest('BTCUSDT','1h',undefined,4),e=>e.bybitCode===10006&&isTransient(e));
}).then(()=>console.log('Exhausted Bybit HTTP/API retries preserve status for watch-loop recovery')).catch(e=>{console.error(e);process.exitCode=1;});
