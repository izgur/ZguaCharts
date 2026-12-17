const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const now=Math.floor(Date.now()/1000),end=Math.floor((now-120)/3600)*3600;
const ids=['price','oi','oi-change','pressure','liquidations','cvd','vwap','funding','basis'];
const points=Array.from({length:12},(_,i)=>({time:end-(11-i)*3600,value:65000+i}));
function fixture(frame='1h',offset=0){return {frame,asOf:now+offset,symbol:'BTCUSDT',source:'Bybit',displayOnly:true,warnings:['Fixture publication gap'],positioning:[],events:[],panels:ids.map(id=>({id,name:id,interval:frame,unit:['pressure','funding','basis','oi-change'].includes(id)?'%':'USDT',updated:now,stale:id==='funding',reportedEvents:2,completeBuckets:1,partialBuckets:1,warnings:id==='liquidations'?['Fixture partial coverage']:[],series:id==='pressure'?[{name:'Spot',data:points.filter(p=>p.time!==end-3600)},{name:'Perpetual',data:points}]:[{name:id,data:id==='funding'?[{time:end-7200,value:.01}]:points.map(p=>({...p,value:id==='liquidations'?-300:p.value,partial:id==='liquidations',breakBefore:id==='cvd'&&p.time===end-3600}))}]}))};}
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   window.__inspectionCharts=new Map();window.__minuteCallbacks=[];
   const interval=window.setInterval;window.setInterval=(fn,ms,...args)=>{if(ms===60000)window.__minuteCallbacks.push(fn);return interval(fn,ms,...args);};
   let lib;Object.defineProperty(window,'LightweightCharts',{get:()=>lib,set:value=>{lib={...value,createChart:(host,options)=>{
    const chart=value.createChart(host,options),record={chart,crosshair:[],click:[],marks:[]};window.__inspectionCharts.set(host.closest('[data-id]').dataset.id,record);
    const subscribe=chart.subscribeCrosshairMove.bind(chart),click=chart.subscribeClick.bind(chart),set=chart.setCrosshairPosition.bind(chart),clear=chart.clearCrosshairPosition.bind(chart);
    chart.subscribeCrosshairMove=fn=>{record.crosshair.push(fn);subscribe(fn);};chart.subscribeClick=fn=>{record.click.push(fn);click(fn);};
    chart.setCrosshairPosition=(v,t,s)=>{record.marks.push({v,t});return set(v,t,s);};chart.clearCrosshairPosition=()=>{record.marks.push(null);return clear();};return chart;
   }};}});
  });
  let requests=0;await page.route('**/api/market-data/btc-context?*',r=>{requests++;const frame=new URL(r.request().url()).searchParams.get('interval');return r.fulfill({json:fixture(frame,requests-1)});});
  await page.goto('http://127.0.0.1:5001/btc-context?timeframe=1h');await page.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='ready');
  assert.equal(await page.locator('#context-sync').isChecked(),false);
  await page.locator('#context-inspection>summary').click();
  await page.evaluate(time=>{for(const fn of window.__inspectionCharts.get('price').crosshair)fn({time});},end-3600);
  assert((await page.locator('#inspection-time').textContent()).includes(new Date((end-3600)*1000).toISOString().slice(0,19).replace('T',' ')));
  const rows=page.locator('#inspection-values tr');
  assert((await rows.filter({hasText:'pressure / Spot'}).textContent()).includes('Unavailable'));
  assert((await rows.filter({hasText:'funding / funding'}).textContent()).includes('Unavailable'));
  assert((await rows.filter({hasText:'funding / funding'}).textContent()).includes('Stale source'));
  assert((await rows.filter({hasText:'liquidations / liquidations'}).textContent()).includes('Partial interval'));
  assert((await rows.filter({hasText:'cvd / cvd'}).textContent()).includes('Segment start'));
  const linked=await page.evaluate(()=>({oi:window.__inspectionCharts.get('oi').marks.at(-1),funding:window.__inspectionCharts.get('funding').marks.at(-1)}));
  assert.equal(linked.oi.t,end-3600);assert.equal(linked.funding,null,'Missing exact funding observation must not get a substituted crosshair');
  const before=await page.locator('#context-status').textContent();await page.locator('#inspection-pin').click();
  assert.equal(await page.locator('#inspection-pin').getAttribute('aria-pressed'),'true');assert(await page.locator('#context-refresh').isDisabled());assert(await page.locator('[data-frame="15m"]').isDisabled());assert(await page.locator('#inspection-select').isDisabled());
  await page.evaluate(time=>{for(const fn of window.__inspectionCharts.get('price').crosshair)fn({time});window.__minuteCallbacks.forEach(fn=>fn());},end);
  await page.waitForTimeout(200);assert.equal(requests,1);assert.equal(await page.locator('#context-status').textContent(),before);assert((await page.locator('#inspection-time').textContent()).includes('Pinned'));
  const downloadPromise=page.waitForEvent('download');await page.locator('#inspection-export').click();const download=await downloadPromise;
  const exported=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
  assert.deepEqual(exported.snapshot,fixture('1h',0));assert.equal(exported.selectedTime,end-3600);assert.equal(exported.pinned,true);assert(exported.inspection.find(p=>p.panel==='funding').value===null);assert(download.suggestedFilename().endsWith('.json'));
  await page.screenshot({path:'reports/ui-checks/btc-context-inspection-desktop.png'});
  await page.locator('#inspection-pin').click();assert.equal(await page.locator('#context-refresh').isDisabled(),false);
  await page.locator('#inspection-select').selectOption(String(end-7200));assert((await rows.filter({hasText:'funding / funding'}).textContent()).includes('0.01%'));
  await page.evaluate(time=>{for(const fn of window.__inspectionCharts.get('price').click)fn({time});},end);assert.equal(await page.locator('#inspection-select').inputValue(),String(end));
  await page.locator('#context-refresh').click();await page.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='ready');assert.equal(requests,2);assert.equal(await page.locator('#inspection-select').inputValue(),String(end));
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert((await page.locator('#inspection-select').boundingBox()).width>=200,'Timestamp selector must remain readable on mobile');
  await page.locator('#inspection-select').selectOption(String(end-3600));await page.locator('#inspection-pin').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('#inspection-pin').getAttribute('aria-pressed'),'true');
  await page.screenshot({path:'reports/ui-checks/btc-context-inspection-mobile.png',fullPage:false});
  assert.deepEqual(errors,[]);
  console.log('BTC inspection browser: independent linked cursor, exact gaps, partial/stale/reset flags, pin/refresh freeze, JSON download, release, keyboard and mobile passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
