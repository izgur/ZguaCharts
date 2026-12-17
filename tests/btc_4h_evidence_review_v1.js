'use strict';
const a = require('node:assert/strict'), P = require('../scripts/btc_plan1_policy_v1');
const {totals, compare, sensitivity, entryMap} = require('../scripts/report_btc_4h_evidence_review_v1');
const trade = (i, gross, fees = 1, slip = .2) => ({side: 'long', entrySignalTime: P.FROM + i * 28800,
  entryFillTime: P.FROM + i * 28800 + 14400, exitFillTime: P.FROM + i * 28800 + 14700,
  grossPnl: gross, feePaid: fees, slippagePaid: slip, netPnl: gross - fees - slip});
const control = [trade(0, 10), trade(1, -5)], candidate = [trade(0, 12), trade(2, 3)];
const v = totals(control); a.equal(v.count, 2); a.equal(v.grossPct, .05); a.equal(v.feesOnlyPct, .03);
a.ok(Math.abs(v.netPct - .026) < 1e-12); a.equal(totals([]).netPct, null);
const c = compare(control, candidate); a.equal(c.commonCandidate.count, 1); a.equal(c.controlOnly.count, 1); a.equal(c.candidateOnly.count, 1);
a.ok(Math.abs(c.decomposition.netPct.wholeDifferencePp - .1) < 1e-12);
const s = sensitivity(control)[0]; a.equal(s.count, 1); a.equal(s.grossPct, -.05); a.ok(Math.abs(s.netPct + .062) < 1e-12);
a.throws(() => totals([{...trade(0, 1), netPnl: 100}]), /accounting/);
a.throws(() => totals([{...trade(0, 1), feePaid: NaN}]), /accounting/);
a.throws(() => entryMap([trade(0, 1), trade(0, 1)]), /chronology|Duplicate/);
a.throws(() => entryMap([{...trade(0, 1), entrySignalTime: P.END}]), /scope/);
a.throws(() => entryMap([{...trade(0, 1), entryFillTime: P.FROM}]), /scope/);
a.equal(compare([], []).commonCandidate.netPct, null);
console.log('Evidence review fixtures passed: accounting, empty cohorts, matched paths, winner sensitivity and chronology firewall');
