'use strict';
const assert = require('node:assert/strict');
const {attribution, passiveRisk} = require('../scripts/report_btc_plan1_review_v1');
const P = require('../scripts/btc_plan1_policy_v1');
const rows = attribution([{exitFillTime: P.FROM, grossPnl: 100, feePaid: 10, slippagePaid: 2, netPnl: 88}]);
assert.equal(rows[0].grossPct, 1); assert.equal(rows[0].feesOnlyPct, .9); assert.equal(rows[0].netPct, .88);
const input = {to: P.FROM + 28800, signals: [{time: P.FROM, open: 100, close: 100}, {time: P.FROM + 14400, open: 100, close: 50}],
  execution: [{time: P.FROM, low: 100}, {time: P.FROM + 14400, low: 50}]};
assert(passiveRisk(input).drawdownPct > 50);
assert.equal(passiveRisk(input).exposurePct, 100);
console.log('Plan1 separate review fixtures passed: cost/year attribution and passive marked risk.');
