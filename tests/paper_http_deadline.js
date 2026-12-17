const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),{EventEmitter}=require('events');
function load(get){const timers=[],ctx={module:{exports:{}},require:n=>n==='https'?{get}:n==='../utils/logger'?{info:()=>{},warn:()=>{}}:require(n),process:{cwd:()=>process.cwd()},console,URL,Buffer,setTimeout:(fn,ms)=>{const t={fn,ms,cleared:false};timers.push(t);return t;},clearTimeout:t=>t.cleared=true};vm.runInNewContext(fs.readFileSync(path.resolve('core/data/index.js'),'utf8')+'\nmodule.exports.raw=rawHttpGetJson;module.exports.backoff=retryDelay;',ctx);return {api:ctx.module.exports,timers};}
(async()=>{
 let request=new EventEmitter();request.destroy=e=>request.emit('error',e);const hung=load(()=>request),pending=hung.api.raw('https://example.invalid');hung.timers.find(t=>t.ms===30000).fn();await assert.rejects(pending,e=>e.code==='ETIMEDOUT');
 const html=load((url,cb)=>{const req=new EventEmitter();req.destroy=e=>req.emit('error',e);queueMicrotask(()=>{const res=new EventEmitter();res.statusCode=503;res.headers={};cb(res);res.emit('data',Buffer.from('temporary bad gateway'));res.emit('end');});return req;});assert.equal((await html.api.raw('https://example.invalid')).statusCode,503);assert(html.timers[0].cleared);
 for(const mode of ['aborted','oversize','bad-json']){
  const sample=load((url,cb)=>{const req=new EventEmitter();req.destroy=e=>req.emit('error',e);queueMicrotask(()=>{const res=new EventEmitter();res.statusCode=200;res.headers={};cb(res);if(mode==='aborted')res.emit('aborted');else{res.emit('data',mode==='oversize'?Buffer.alloc(8*1024*1024+1):Buffer.from('invalid JSON'));res.emit('end');}});return req;});
  await assert.rejects(sample.api.raw('https://example.invalid'),e=>mode==='aborted'?e.code==='ECONNRESET':mode==='oversize'?e.code==='RESPONSE_TOO_LARGE':e.name==='SyntaxError');
 }
 const backoff=load(()=>{});backoff.api.backoff({'x-bapi-limit-reset-timestamp':Date.now()+999999999},0);assert.equal(backoff.timers[0].ms,60000);
 console.log('Paper HTTP: absolute request deadline, retryable non-JSON 503 and capped rate-limit waits passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
