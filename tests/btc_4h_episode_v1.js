'use strict';
const assert = require('node:assert/strict');
const R = require('../scripts/btc_4h_episode_rules_v1');
const frame = Array.from({length: 360}, (_, i) => ({time: i * 14400, close: i >= 168 ? 101 : 100}));
assert.equal(R.episodeStart(frame, 167), null);
assert.equal(R.episodeStart(frame, 200), 168 * 14400);
const trade = {entrySignalTime: 170 * 14400};
assert.equal(R.usedEpisode(frame, 200, [trade]), true);
assert.equal(R.usedEpisode(frame, 200, [{entrySignalTime: 160 * 14400}]), false);
assert.equal(R.usedEpisode(frame, 200, [{entrySignalTime: 201 * 14400}]), false);
frame[190].close = 100;
assert.equal(R.episodeStart(frame, 200), 191 * 14400);
assert.equal(R.usedEpisode(frame, 200, [trade]), false);
assert.equal(R.episodeStart(frame, 190), null);
const prefix = frame.slice(0, 201);
assert.equal(R.episodeStart(prefix, 200), R.episodeStart(frame, 200));
frame[201].close = 1e8;
assert.equal(R.episodeStart(prefix, 200), R.episodeStart(frame, 200));
assert.throws(() => R.usedEpisode(frame, 200, [{}]));
const parent = {names: [R.CONTROL], isStrategy: name => name === R.CONTROL,
  candidates: () => [{id: R.CONTROL, strategy: R.CONTROL, params: {maxHoldBars: 48}}],
  entry: (f, i, s, p) => ({passed: !s.position && !s.pendingEntry && R.positive(f, i),
    blockers: [], side: 'long', mapped: p.strategyName}),
  exit: (f, i, p, params) => params.strategyName};
const adapter = R.create(parent), params = {strategyName: R.CANDIDATE};
assert.equal(adapter.entry(frame, 200, {trades: []}, params).passed, true);
assert.equal(adapter.entry(frame, 200, {trades: [{entrySignalTime: 195 * 14400}]}, params).passed, false);
assert.equal(adapter.entry(frame, 200, {trades: [trade]}, params).passed, true);
assert.equal(adapter.entry(frame, 200, {position: {}, trades: []}, params).passed, false);
assert.equal(adapter.entry(frame, 200, {pendingEntry: {}, trades: []}, params).passed, false);
assert.equal(adapter.entry(frame, 200, {trades: [{entrySignalTime: 195 * 14400}]}, {strategyName: R.CONTROL}).passed, true);
assert.equal(adapter.exit(frame, 200, {}, params), R.CONTROL);
assert.deepEqual(adapter.candidates()[1].params, adapter.candidates()[0].params);
assert.equal(adapter.isStrategy(R.CANDIDATE), true);
console.log('BTC 4h episode isolated rule fixtures passed');
