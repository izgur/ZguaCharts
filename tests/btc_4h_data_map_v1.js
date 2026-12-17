'use strict';
const a = require('node:assert/strict'), P = require('../scripts/btc_plan1_policy_v1');
const {classify} = require('../scripts/audit_btc_4h_data_map_v1');
a.equal(classify(P.FROM, P.END), 'reused-development-only');
a.equal(classify(P.FROM - 14400, P.END), 'denied-not-approved-scoring-history');
a.equal(classify(P.FROM, P.END + 14400), 'denied-not-approved-scoring-history');
a.throws(() => classify(P.END, P.FROM)); a.throws(() => classify(NaN, P.END));
console.log('Data map range fixtures passed; no market or reserved outcomes read');
