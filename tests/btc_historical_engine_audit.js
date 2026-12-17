const assert=require('assert'),path=require('path'),a=require('../scripts/btc_historical_engine_audit');
for(const [tf,seconds,warmup]of [['15m',900,400],['1h',3600,400],['4h',14400,600]])for(const mode of ['both-touched','gap-stop','entry-bar-stop'])assert(a.fixture(path.resolve('reports/research-campaigns/btc-entry-comparison-v4',tf,'engine'),tf,seconds,warmup,mode).ok);
assert.throws(()=>a.closeEnough(1,2,.01,'test'));assert.throws(()=>a.aggregate([{time:1}],900));
console.log('Frozen engine hand-calculated fixtures: all three timeframes, same-bar stop-before-target, adverse gaps, entry-bar stops and cash arithmetic passed');
