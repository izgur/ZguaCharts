const assert = require('assert'), { EventEmitter } = require('events');
const { command, validate, supervise } = require('../scripts/run_bounded_research_worker');
const { feasibility, costReview } = require('../scripts/review_btc_research_progress_v1');
const auth = { symbol: 'BTCUSDT', paperOnly: true, publicDataOnly: true, endsAt: '2026-12-30T23:00:00Z' };
const now = Date.parse('2026-11-09T00:00:00Z'), end = now + 86400000;
assert.equal(validate('paper',new Date(end).toISOString(),auth,now),end);
assert.throws(()=>validate('linear','2026-11-17T00:00:00Z',auth,now));
assert.throws(()=>validate('paper','2026-12-31T00:00:00Z',auth,Date.parse('2026-12-29T00:00:00Z')));
assert.throws(()=>command('live'));
function fixture() {
 const child = new EventEmitter(), timers = [], killed = [], written = [], exits = [];
 child.pid=1;child.kill=s=>killed.push(s);
 supervise('paper',end,{spawn:(exe,args,options)=>{assert(options.windowsHide);assert.equal(options.env.ZGUA_LOCAL_ONLY,'1');return child;},now:()=>now,timer:(fn,delay)=>{timers.push({fn,delay});return timers.length;},clear:()=>{},write:r=>written.push(r),finish:c=>exits.push(c)});
 return {child,timers,killed,written,exits};
}
let f=fixture();f.child.emit('exit',0,null);assert.equal(f.written.at(-1).phase,'complete');assert.deepEqual(f.exits,[0]);
f=fixture();f.child.emit('exit',1,null);assert(f.written.at(-1).permanentError);assert.deepEqual(f.exits,[1]);
f=fixture();f.timers[0].fn();assert.deepEqual(f.killed,['SIGTERM']);f.child.emit('exit',null,'SIGTERM');assert(!f.written.at(-1).permanentError);
f=fixture();f.timers[1].fn();assert.deepEqual(f.killed,['SIGKILL']);
f=fixture();f.child.emit('error',new Error('spawn failed'));f.child.emit('exit',1,null);assert.deepEqual(f.exits,[1]);
const plan={developmentStart:now,developmentEnd:now+21*86400000,gates:{developmentEpisodes:100,developmentDays:7}};
const report={stage:'development',bounds:{start:now,end:now+7*86400000},results:[{name:'Btc15mTest',filtered:{count:9,days:2},failures:['insufficient_episodes']}]};
const row=feasibility(report,plan)[0];assert.equal(row.episodesStillRequired,91);assert.equal(row.samePaceTotalIllustration,27);assert.equal(row.sampleFeasibility,'current_samples_insufficient');
assert.throws(()=>feasibility({...report,stage:'validation'},plan));
assert.throws(()=>costReview({symbol:'ETHUSDT'}));
console.log('Bounded recovery: command allowlist, hard caps, local-only child, clean/error/deadline exits and development-only feasibility passed');
