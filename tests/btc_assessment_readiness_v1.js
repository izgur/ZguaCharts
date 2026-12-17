'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '..'), BASE = path.join(ROOT, 'reports/research-campaigns');
const digest = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
async function boundaryFixtures() {
  const memory = new Map(), reads = [], writes = [], realDate = Date;
  const aDir = path.join(BASE, 'btc-prospective-flow-v1'), bDir = path.join(BASE, 'btc-event-flow-prospective-v1');
  const a = JSON.parse(fs.readFileSync(path.join(aDir, 'plan.json'))), b = JSON.parse(fs.readFileSync(path.join(bDir, 'plan.json')));
  for (const [dir, plan] of [[aDir, a], [bDir, b]]) {
    memory.set(path.join(dir, 'plan.json'), JSON.stringify(plan));
    memory.set(path.join(dir, 'plan.receipt.json'), JSON.stringify({hash: digest(plan)}));
  }
  // Only source code/registered plans come from disk; every test journal/output is virtual.
  const sourceFiles = new Map(fs.readdirSync(path.join(ROOT, 'scripts')).filter(n => n.endsWith('.js'))
    .map(n => [path.join(ROOT, 'scripts', n), null]));
  let clock = a.developmentEnd - 1, qualityReads = 0;
  const fakeFs = {
    readFileSync(file, encoding) {
      file = path.resolve(file); reads.push(file);
      if (memory.has(file)) return encoding ? memory.get(file) : Buffer.from(memory.get(file));
      if (sourceFiles.has(file)) return fs.readFileSync(file, encoding);
      throw Error('Fixture refused unexpected read: ' + file);
    },
    existsSync(file) {
      file = path.resolve(file);
      if (file.startsWith(path.join(ROOT, 'reports/market-event-flow-v1') + path.sep)) {
        reads.push(file);
        const match = path.basename(file).match(/(\d{4}-\d{2}-\d{2})/);
        if (!match || Date.parse(match[1] + 'T00:00:00Z') >= b.developmentEnd) throw Error('Fixture detected post-development journal access');
      }
      return file === aDir || file === bDir || memory.has(file);
    },
    readdirSync(dir) { return [...memory.keys()].filter(f => path.dirname(f) === path.resolve(dir)).map(f => path.basename(f)); },
    writeFileSync(file, value, options) {
      file = path.resolve(file);
      if (![aDir, bDir].includes(path.dirname(file))) throw Error('Fixture write outside virtual protocol directories');
      if (options?.flag === 'wx' && memory.has(file)) throw Error('EEXIST fixture');
      memory.set(file, String(value)); writes.push(file);
    },
    unlinkSync(file) { if (!memory.delete(path.resolve(file))) throw Error('Missing fixture lock'); },
    mkdirSync() { throw Error('Fixture plans already registered'); }
  };
  const quality = {
    async readSpotExecutionAudit() {
      qualityReads++;
      return {assessment: {rows: [
        {minute: a.developmentEnd - 60000, lastReceiveTime: a.developmentEnd - 1, lastBookReceiveTime: a.developmentEnd - 1},
        {minute: a.developmentEnd + 60000, lastReceiveTime: a.developmentEnd + 119999, lastBookReceiveTime: a.developmentEnd + 119999}
      ]}};
    },
    async readSpotPublicationAvailability({assessment}) {
      assert(assessment.rows.every(r => r.minute + 60000 <= a.developmentEnd));
      return {availabilityByMinuteMs: {}, summary: {fixture: true}};
    },
    joinSpotExecutionOpportunities() { return []; }
  };
  const processStub = {pid: 123, argv: ['node', 'fixture', '--checkpoint']};
  class Clock extends realDate { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } }
  let original;
  function load(name) {
    const module = {exports: {}}, filename = path.join(ROOT, 'scripts', name);
    const requireFixture = id => {
      if (id === 'fs') return fakeFs;
      if (id === 'path') return path;
      if (id === 'crypto') return crypto;
      if (id === './btc_spot_execution_quality') return quality;
      if (id === './btc_prospective_flow_v1') return original;
      if (['./btc_spot_flow_edge_audit', './btc_entry_quality_metrics', './btc_research_cost_views'].includes(id)) return require(path.join(ROOT, 'scripts', id));
      throw Error('Unexpected fixture dependency ' + id);
    };
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {module, exports: module.exports, require: requireFixture,
      __dirname: path.dirname(filename), __filename: filename, Date: Clock, process: processStub, console: {log() {}, error() {}}}, {filename});
    return module.exports;
  }
  original = load('btc_prospective_flow_v1.js');
  const event = load('btc_event_flow_protocol_v1.js');
  assert.throws(() => original.stageBounds(a, 'validation', a.validationEnd - 1), /locked/);
  assert.throws(() => event.bounds(b, 'validation', b.validationEnd - 1), /locked/);
  assert.equal(original.stageBounds(a, 'development', b.validationEnd).end, a.developmentEnd);
  assert.equal(event.bounds(b, 'development', b.validationEnd).end, b.developmentEnd);
  await original.main(['--checkpoint']); event.main();
  assert(!memory.has(path.join(aDir, 'development-final.json')));
  assert(!memory.has(path.join(bDir, 'development-final.json')));
  clock = a.developmentEnd;
  await original.main(['--checkpoint']); event.main();
  for (const dir of [aDir, bDir]) {
    const result = JSON.parse(memory.get(path.join(dir, 'development-final.json')));
    assert.equal(result.stage, 'development'); assert.equal(result.bounds.end, a.developmentEnd);
    const input = JSON.parse(memory.get(path.join(dir, 'development-final-input.json')));
    const rows = input.rows || input.assessment.rows;
    assert(rows.every(r => r.minute + 60000 <= a.developmentEnd));
  }
  const before = {reads: qualityReads, writes: writes.length};
  clock = Date.parse('2026-12-01T00:00:00Z');
  await original.main(['--checkpoint']); event.main();
  assert.equal(qualityReads, before.reads, 'sealed original development must be reused');
  assert.equal(writes.length, before.writes + 2, 'reuse writes only two virtual transient locks');
  clock = a.validationEnd - 1;
  await assert.rejects(original.main(['--validate']), /locked/);
  clock = b.validationEnd - 1; processStub.argv[2] = '--validate';
  assert.throws(() => event.main(), /locked/);
  assert.equal(qualityReads, before.reads);
  assert(!reads.some(f => /[\\/]validation(?:-input)?\.json$/.test(f)));
  assert(![...memory.keys()].some(f => /[\\/]validation(?:-input)?\.json$/.test(f)));
  return {passed: true, fixtureOnly: true, cases: ['pre-cutoff remains development', 'exact Nov24 cutoff seals development',
    'post-cutoff bounds clamp', 'sealed checkpoint reuse without new original market read',
    'event journal reads bounded before Nov24', 'original validation locked until Dec15',
    'event validation locked until Dec30 23UTC', 'no validation artifacts read or written', 'all writes virtual']};
}
function reportUnits() {
  const R = require('../scripts/report_btc_assessment_readiness_v1');
  const start = Date.parse('2026-11-03T00:00:00Z'), end = Date.parse('2026-11-24T00:00:00Z');
  const plan = {developmentStart: start, developmentEnd: end, validationStart: end, validationEnd: Date.parse('2026-12-15T00:00:00Z'),
    timeframes: [{name: '15m', developmentEpisodes: 100, validationEpisodes: 50}], developmentDays: 7, validationDays: 5, minimumBlocks: 5};
  const names = ['validation.json', 'development-final.json', 'development-2026-11-20-input.json', 'development-2026-11-24.json', 'development-2026-11-20.json'];
  assert.equal(R.developmentName(names, plan, end - 1), 'development-2026-11-20.json');
  assert.equal(R.developmentName(names, plan, end), 'development-final.json');
  assert.equal(R.timestampName('2026-11-20T20-20-34-572Z.json'), Date.parse('2026-11-20T20:20:34.572Z'));
  for (const n of ['2026-02-30T20-20-34-572Z.json', '2026-11-20T24-20-34-572Z.json', 'validation.json']) assert.equal(R.timestampName(n), null);
  assert.equal(R.schedule(plan, 'development-final', end).validationStatus, 'locked-no-preview');
  assert.equal(R.schedule(plan, 'development-final', plan.validationEnd).assessmentPerformedByThisReport, false);
  const results = Array.from({length: 3}, (_, i) => ({name: 'fixture-' + i, intendedTimeframe: '15m', filtered: {count: i ? 1 : 0, days: i ? 1 : 0,
    grossBps: 0, bybitFeesOnlyBps: -20, netBps: -24, euNetBps: -54, doubleCostNetBps: -48}, absoluteDoubleCostInterval: {blocks: 0}, failures: ['fixture'], passes: false}));
  const views = R.cells({results}, plan, 'event');
  assert.equal(views[0].grossBps, null); assert.equal(views[0].netBps, null);
  assert.equal(views[1].grossBps, 0); assert.equal(views[1].netBps, -24);
  assert.equal(views[0].required.episodes, 100); assert.equal(views[0].required.validationEpisodes, 50);
  assert.throws(() => R.cells({results: results.slice(1)}, plan, 'event'), /count/);
  return {passed: true, fixtureOnly: true, cases: ['development-only selector', 'strict timestamps', 'date eligibility is not assessment', 'empty economics unavailable', 'nonempty zero preserved', 'fixed sample gates', 'missing cells rejected']};
}
module.exports = {boundaryFixtures, reportUnits};
if (require.main === module) boundaryFixtures().then(r => console.log(JSON.stringify({boundary: r, report: reportUnits()}))).catch(e => {console.error(e.stack); process.exitCode = 1;});
