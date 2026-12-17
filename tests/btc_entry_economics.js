const assert=require('assert'),{audit}=require('../scripts/btc_entry_economics');
const r=audit([{grossPnl:2,feePaid:2,slippagePaid:1,netPnl:-1,exitReason:'stop'},{grossPnl:-2,feePaid:1,slippagePaid:0,netPnl:-3}]);
assert.equal(r.net,-4);assert.equal(r.costFlippedWinners,1);assert.equal(r.negativeGrossTrades,1);assert.equal(r.diagnosis,'entry_exit_edge_negative_before_costs');
assert.equal(audit([]).meanGross,null);assert.throws(()=>audit([{grossPnl:2,netPnl:3,feePaid:0,slippagePaid:0}]));
console.log('Entry economics: reconciliation, gross/net attribution and empty samples passed');
