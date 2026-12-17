const assert = require('assert'), { spawn } = require('child_process');
const { supervise } = require('../scripts/run_bounded_research_worker');
async function main() {
  const rows = [];
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Fixture child failed to stop at deadline')), 5000);
    supervise('paper', Date.now() + 1800, {
      spawn: () => spawn(process.execPath, ['-e', 'setInterval(()=>{},100)'], { windowsHide: true, stdio: 'ignore' }),
      now: Date.now, timer: setTimeout, clear: clearTimeout, write: r => rows.push(r),
      finish: code => { clearTimeout(timeout); try { assert.equal(code, 0); resolve(); } catch (e) { reject(e); } }
    });
  });
  assert.equal(rows[0].phase, 'running');
  assert(rows.some(r => r.phase === 'deadline-stopping'));
  assert.equal(rows.at(-1).phase, 'complete');
  assert(rows.at(-1).deadlineReached);
  console.log('Actual isolated fixture child stopped at bounded deadline; no paper/collector command or candidate file was used');
}
main().catch(e => { console.error(e.stack); process.exitCode = 1; });
