const assert=require('assert'),{correlation,partial}=require('../scripts/btc_spot_flow_feature_diagnostics');
assert.equal(correlation([{x:1,y:2},{x:2,y:4},{x:3,y:6}],'x','y'),1);
assert.equal(correlation([{x:1,y:2},{x:1,y:4},{x:1,y:6}],'x','y'),null);
assert.equal(partial([{priceMomentumBps:1,grossBps:2,takerImbalance:1},{priceMomentumBps:2,grossBps:4,takerImbalance:2},{priceMomentumBps:3,grossBps:6,takerImbalance:3}],'takerImbalance'),null);
console.log('Flow continuous diagnostics: correlation and collinearity fail-closed cases passed');
