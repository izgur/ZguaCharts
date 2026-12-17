const assert=require('node:assert/strict');
const {inspect}=require('../scripts/diagnose_btc_history');
const bar=time=>({time,open:100,high:102,low:99,close:101,volume:1});
assert.equal(inspect([0,300,600].map(bar),0,900).missing,0);
assert.deepEqual(inspect([0,900].map(bar),0,1200).gaps.map(g=>[g.from,g.to,g.bars]),[[300,900,2]]);
assert.deepEqual(inspect([0,300,300,600].map(bar),0,900).duplicates,[300]);
assert.equal(inspect([{...bar(0),volume:-1}],0,300).invalid.length,1);
assert.equal(inspect([bar(0),bar(120)],0,300,60).missing,3);
console.log('History diagnostics: exact gap ranges, duplicates, invalid OHLCV and 1m completeness checks passed.');
