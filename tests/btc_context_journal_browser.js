const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const now=Math.floor(Date.now()/1000),end=Math.floor((now-120)/3600)*3600,ids=['price','oi','oi-change','pressure','liquidations','cvd','vwap','funding','basis'];
function fixture(offset=0){return {frame:'1h',asOf:now+offset,anchor:null,symbol:'BTCUSDT',source:'Bybit',displayOnly:true,warnings:['Fixture gap'],events:[],positioning:[],panels:ids.map(id=>({id,name:id,unit:'USDT',interval:'1h',updated:now,stale:false,reportedEvents:0,completeBuckets:0,partialBuckets:1,warnings:['Partial coverage'],series:[{name:id,data:Array.from({length:8},(_,i)=>({time:end-(7-i)*3600,value:65000+i+offset,partial:id==='liquidations'}))}]}))};}
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.__journalTimers=[];const interval=window.setInterval;window.setInterval=(fn,ms,...args)=>{if(ms===60000)window.__journalTimers.push(fn);return interval(fn,ms,...args);};});
  let requests=0;await page.route('**/api/market-data/btc-context?*',r=>r.fulfill({json:fixture(requests++)}));
  await page.goto('http://127.0.0.1:5001/btc-context?timeframe=1h');await page.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='ready');
  await page.locator('#context-journal>summary').click();await page.waitForFunction(()=>document.querySelector('#journal-status').textContent.includes('loaded'));
  assert(await page.locator('#journal-save').isDisabled());
  await page.locator('#context-inspection>summary').click();await page.locator('#inspection-select').selectOption(String(end-3600));await page.locator('#inspection-pin').click();
  const note='<img src=x onerror=alert(1)> OI context';await page.locator('#journal-note').fill(note);await page.locator('#journal-save').click();await page.waitForFunction(()=>document.querySelector('#journal-status').textContent.includes('saved in'));
  assert.equal(await page.locator('#journal-note').inputValue(),'');assert.equal(await page.locator('#journal-entries img').count(),0);assert((await page.locator('#journal-entries').textContent()).includes(note));
  await page.locator('#journal-search').fill('funding');assert((await page.locator('#journal-entries').textContent()).includes('No matching'));await page.locator('#journal-search').fill('OI');assert.equal(await page.locator('[data-observation]').count(),1);
  await page.reload();await page.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='ready');await page.locator('#context-journal>summary').click();await page.waitForFunction(()=>document.querySelector('[data-observation]'));
  const savedLayout=await page.evaluate(()=>({layout:localStorage.getItem('zgua-btc-context-layout-v1'),views:localStorage.getItem('zgua-btc-context-views-v1')}));
  await page.locator('[aria-label="Open saved observation"]').click();await page.waitForFunction(()=>!document.querySelector('#context-review').hidden);
  const archiveRequests=requests;assert((await page.locator('#context-status').textContent()).includes('Saved observation'));assert.equal(await page.locator('#inspection-select').inputValue(),String(end-3600));
  const reviewViews=await page.evaluate(()=>localStorage.getItem('zgua-btc-context-views-v1'));
  await page.evaluate(()=>window.__journalTimers.forEach(fn=>fn()));await page.waitForTimeout(150);assert.equal(requests,archiveRequests,'Opening and reviewing must not fetch new context data');
  await page.locator('#context-inspection>summary').click();await page.locator('#inspection-pin').click();await page.evaluate(()=>window.__journalTimers.forEach(fn=>fn()));await page.waitForTimeout(150);assert.equal(requests,archiveRequests,'Unpinning a saved review must not resume current-data requests');
  const downloadPromise=page.waitForEvent('download');await page.locator('[aria-label="Export saved observation"]').click();const download=await downloadPromise,exported=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
  assert.deepEqual(exported.captured.snapshot,fixture(0));assert.equal(exported.captured.selectedTime,end-3600);assert.equal(exported.observation.note,note);assert.equal(exported.observation.sha256.length,64);
  assert.equal(await page.evaluate(()=>localStorage.getItem('zgua-btc-context-views-v1')),reviewViews,'Review must not overwrite saved current-data views');
  await page.screenshot({path:'reports/ui-checks/btc-context-journal-desktop.png'});
  await page.getByRole('button',{name:'Edit observation note',exact:true}).click();await page.getByRole('textbox',{name:'Edit observation note',exact:true}).fill('Reviewed BTC pressure');await page.locator('[aria-label="Save note changes"]').click();await page.waitForFunction(()=>document.querySelector('#journal-status').textContent==='Note updated.');assert((await page.locator('#journal-entries').textContent()).includes('Reviewed BTC pressure'));
  await page.locator('#context-review-return').click();assert(await page.locator('#context-review').isHidden());assert(!(await page.locator('#context-status').textContent()).includes('Saved observation'));assert.equal(requests,archiveRequests);
  const currentLayout=await page.evaluate(()=>({layout:localStorage.getItem('zgua-btc-context-layout-v1'),views:localStorage.getItem('zgua-btc-context-views-v1')}));assert.equal(currentLayout.layout,savedLayout.layout);
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.locator('#context-journal').scrollIntoViewIfNeeded();await page.screenshot({path:'reports/ui-checks/btc-context-journal-mobile.png'});
  await page.locator('[aria-label="Delete observation"]').click();await page.locator('[aria-label="Cancel deletion"]').click();assert.equal(await page.locator('[data-observation]').count(),1);
  await page.locator('[aria-label="Delete observation"]').click();await page.locator('[aria-label="Confirm delete observation"]').click();await page.waitForFunction(()=>document.querySelector('#journal-status').textContent==='Observation deleted.');assert.equal(await page.locator('[data-observation]').count(),0);
  // Separate databases exercise transaction bounds, racing writers and corruption.
  const checks=await page.evaluate(async captured=>{
   const J=window.BtcContextJournal,store=J.createStore(indexedDB,crypto,{dbName:'journal-isolated-fixture',maxCount:2});
   const racing=await Promise.allSettled([store.add(captured,'one'),store.add(captured,'two'),store.add(captured,'three')]);
   const rows=await store.list(),original=await store.get(rows[0].id);await store.edit(rows[0].id,'edited');const edited=await store.get(rows[0].id);
   const tiny=J.createStore(indexedDB,crypto,{dbName:'journal-tiny-fixture',maxTotal:1});let full=false;try{await tiny.add(captured,'small');}catch{full=true;}
   await new Promise((resolve,reject)=>{const open=indexedDB.open('journal-isolated-fixture');open.onsuccess=()=>{const db=open.result,tx=db.transaction('entries','readwrite'),s=tx.objectStore('entries'),r=s.get(rows[0].id);r.onsuccess=()=>s.put({...r.result,snapshotJson:r.result.snapshotJson+' '});tx.oncomplete=()=>{db.close();resolve();};tx.onerror=reject;};});
   let corrupt=false;try{await store.get(rows[0].id);}catch(error){corrupt=error.message.includes('integrity');}
   return {fulfilled:racing.filter(r=>r.status==='fulfilled').length,count:rows.length,full,corrupt,unchanged:original.snapshotJson===edited.snapshotJson&&original.sha256===edited.sha256};
  },exported.captured);
  assert.deepEqual(checks,{fulfilled:2,count:2,full:true,corrupt:true,unchanged:true});assert.deepEqual(errors,[]);
  const denied=await browser.newContext();await denied.addInitScript(()=>{Object.defineProperty(window,'indexedDB',{value:{open(){throw new Error('Local journal storage is unavailable.');}}});});const blocked=await denied.newPage();await blocked.route('**/api/market-data/btc-context?*',r=>r.fulfill({json:fixture()}));await blocked.goto('http://127.0.0.1:5001/btc-context');await blocked.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='ready');await blocked.locator('#context-journal>summary').click();await blocked.waitForFunction(()=>document.querySelector('#journal-status').textContent.includes('unavailable'));await denied.close();
  console.log('BTC journal browser: persistence, exact offline review, notes/search, safe text, export/delete, transaction limits, racing saves, integrity failures, denied storage and mobile passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
