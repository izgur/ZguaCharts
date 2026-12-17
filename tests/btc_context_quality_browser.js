const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
  let qualityRequests=0;page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/btc-context/quality?'))qualityRequests++;});
  await page.goto('http://127.0.0.1:5001/btc-context');
  await page.waitForFunction(()=>document.querySelectorAll('.context-panel').length===9);
  assert.equal(qualityRequests,0,'Inspector must be lazy loaded');
  await page.locator('#context-quality>summary').click();
  await page.waitForFunction(()=>!document.getElementById('quality-refresh').disabled&&document.getElementById('quality-status').textContent.startsWith('Snapshot'));
  await page.locator('#quality-audit-days').selectOption('2026-11-15');
  await page.waitForFunction(()=>document.querySelectorAll('#quality-disagreements tr').length===2);
  const rows=await page.locator('#quality-disagreements tr').allTextContents();
  assert(rows.every(r=>!r.includes('NOT VERIFIED')));assert(rows.some(r=>r.includes('442 / 439')));assert(rows.some(r=>r.includes('147 / 129')));
  assert((await page.locator('#quality-gaps tr').count())>1);
  for(const link of await page.locator('#quality-disagreements a').all()){
   const time=Date.parse((await link.textContent()).replace(' ','T')+':00Z')/1000,href=await link.getAttribute('href'),current=Date.now()/1000;
   if(time>=current-172800&&time<=current)assert(href?.includes('contextTime='),'Recent verified evidence should link to chart coverage');
   else assert.equal(href,null,'Evidence outside loaded chart coverage must not offer a broken chart link');
  }
  assert.equal(await page.evaluate(async()=>{const r=await fetch('/api/market-data/btc-context/quality?day=2026-11-24');return r.status;}),400);
  await page.locator('#context-performance>summary').click();
  await page.locator('#context-refresh').click();await page.waitForFunction(()=>!document.getElementById('context-refresh').disabled);
  await page.waitForFunction(()=>document.querySelector('#context-profile').textContent.includes('context;dur='));
  assert((await page.locator('#context-profile').innerText()).includes('Draw submission'));
  fs.mkdirSync('reports/ui-checks',{recursive:true});
  await page.locator('#context-quality').screenshot({path:'reports/ui-checks/btc-quality-desktop.png'});
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(200);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Quality inspector mobile overflow');
  await page.locator('#context-quality').screenshot({path:'reports/ui-checks/btc-quality-mobile.png'});
  assert.deepStrictEqual(errors,[]);
  console.log('BTC quality inspector: lazy reads, verified audit dates, gap navigation, validation refusal, display timings and mobile fit passed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
