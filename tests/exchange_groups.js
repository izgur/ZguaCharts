const assert=require('node:assert/strict');
const {groups,members,representative}=require('../static/exchange-groups');
const sources={bitget_spot:{exchange:'Bitget'},bitget_perpetual:{exchange:'Bitget'},bitget_coinm:{exchange:'Bitget'},bybit:{exchange:'Bybit'}};
assert.equal(groups(sources).length,2);
assert.deepEqual(members(sources,'bitget_perpetual'),['bitget_spot','bitget_perpetual','bitget_coinm']);
assert.equal(representative(sources,'bitget_coinm'),'bitget_spot');
assert.deepEqual(members(sources,'bybit'),['bybit']);
console.log('Exchange grouping: one venue choice, all actual market source IDs preserved.');
