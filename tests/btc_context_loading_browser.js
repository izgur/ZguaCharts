const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
function fixture(frame='1h'){
 const step={'15m':900,'1h':3600,'4h':14400}[frame],asOf=Math.floor(Date.now()/1000),end=Math.floor((asOf-120)/step)*step;
 const names={price:'BTC perpetual price',oi:'Open interest','oi-change':'OI change',pressure:'Spot / perpetual pressure',liquidations:'Reported BTC liquidations',cvd:'CVD',vwap:'VWAP',funding:'Funding',basis:'Basis'};
 return {frame,asOf,symbol:'BTCUSDT',source:'Bybit',displayOnly:true,warnings:[],positioning:[],positioningStale:false,
  panels:Object.entries(names).map(([id,name])=>({id,name,unit:id==='price'?'USDT':'%',interval:frame,updated:asOf,stale:false,reportedEvents:2,completeBuckets:2,partialBuckets:0,warnings:[],series:[{name,color:'#7ac9ae',data:Array.from({length:12},(_,i)=>({time:end-(11-i)*step,value:id==='price'?65000+i*10:10+i}))}]})),
  events:[{time:end,kind:'Funding',value:.01,unit:'%',partial:false,stale:false}]};
}
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:950}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{let lib;Object.defineProperty(window,'LightweightCharts',{get:()=>lib,set:value=>{lib={...value,createChart:(...args)=>{const c=value.createChart(...args);(window.__testCharts||=[]).push(c);return c;}};}});});
  let mode='slow',release,requests=0;
  await page.route('**/api/market-data/btc-context?*',async route=>{
   requests++;const frame=new URL(route.request().url()).searchParams.get('interval');
   if(mode==='slow'||mode==='timeout')await new Promise(resolve=>release=resolve);
   try{
    if(mode==='http')await route.fulfill({status:503,json:{error:'fixture failure'}});
    else if(mode==='invalid')await route.fulfill({json:{panels:[]}});
    else await route.fulfill({json:fixture(frame)});
   }catch(error){if(!/closed|aborted|Invalid|Target/i.test(error.message))throw error;}
  });
  await page.goto('http://127.0.0.1:5001/btc-context?timeframe=1h');
  await page.waitForFunction(()=>document.querySelectorAll('.context-placeholder[aria-busy=true]').length===9);
  assert.equal(await page.locator('canvas').count(),0);assert(await page.locator('#context-refresh').isDisabled());
  await page.waitForFunction(()=>document.querySelector('#context-request-message').textContent.includes('Taking longer'));
  assert.equal(requests,1);
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  fs.mkdirSync('reports/ui-checks',{recursive:true});
  await page.screenshot({path:'reports/ui-checks/btc-context-loading-mobile.png'});
  mode='ok';release();
  await page.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='ready');
  assert.equal(await page.locator('.context-placeholder').count(),0);
  const canvas=await page.locator('canvas').first().elementHandle(),snapshot=await page.locator('#context-status').textContent();
  await page.evaluate(()=>window.__testCharts[0].timeScale().setVisibleLogicalRange({from:2,to:7}));
  await page.waitForFunction(()=>window.__testCharts[0].timeScale().getVisibleLogicalRange()?.from===2);
  const range=await page.evaluate(()=>window.__testCharts[0].timeScale().getVisibleLogicalRange());
  mode='http';await page.locator('#context-refresh').click();
  await page.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='error');
  assert(await canvas.evaluate(e=>e.isConnected));assert.equal(await page.locator('#context-status').textContent(),snapshot);
  assert.deepEqual(await page.evaluate(()=>window.__testCharts[0].timeScale().getVisibleLogicalRange()),range);
  assert(await page.locator('#context-retry').isVisible());
  await page.screenshot({path:'reports/ui-checks/btc-context-retry-mobile.png'});
  mode='ok';await page.locator('#context-retry').click();
  await page.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='ready');
  assert(await canvas.evaluate(e=>e.isConnected));
  await context.setOffline(true);
  await page.waitForFunction(()=>document.querySelector('#context-request-message').textContent.includes('offline'));
  assert(await canvas.evaluate(e=>e.isConnected));
  const beforeOfflineRetry=requests;await page.locator('#context-retry').click();
  await page.waitForFunction(()=>!document.querySelector('#context-refresh').disabled);
  assert.equal(requests,beforeOfflineRetry,'Offline retry must not dispatch a request');
  await context.setOffline(false);
  await page.waitForFunction(()=>document.querySelector('#context-request-message').textContent.includes('Connection restored'));
  assert.equal(requests,beforeOfflineRetry,'Reconnection must not create a retry loop');
  await page.locator('#context-retry').click();await page.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='ready');
  mode='http';await page.locator('[data-frame="4h"]').click();
  await page.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='error');
  assert(await canvas.evaluate(e=>e.isConnected),'Failed frame change removed old charts');
  assert((await page.locator('#context-request-message').textContent()).includes('Last 1h snapshot retained'));
  assert((await page.locator('#context-events a').first().getAttribute('href')).includes('timeframe=1h'));
  mode='invalid';await page.locator('#context-retry').click();
  await page.waitForFunction(()=>document.querySelector('#context-request-message').textContent.includes('invalid'));
  assert(await canvas.evaluate(e=>e.isConnected));
  mode='timeout';await page.locator('#context-retry').click();
  await page.waitForFunction(()=>document.querySelector('#context-request-message').textContent.includes('timed out'),{},{timeout:20000});
  assert(await canvas.evaluate(e=>e.isConnected));
  mode='ok';release();await page.locator('#context-retry').click();
  await page.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='ready');
  assert(!(await canvas.evaluate(e=>e.isConnected)),'Successful frame replacement did not replace old charts');
  assert((await page.locator('#context-status').textContent()).startsWith('4h snapshot'));
  await page.setViewportSize({width:1440,height:950});await page.screenshot({path:'reports/ui-checks/btc-context-recovered-desktop.png'});
  // A first-load failure must not claim nonexistent previous charts were retained.
  const first=await context.newPage();await first.route('**/api/market-data/btc-context?*',r=>r.fulfill({status:503,json:{}}));
  await first.goto('http://127.0.0.1:5001/btc-context');
  await first.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='error');
  assert((await first.locator('#context-request-message').textContent()).includes('No snapshot loaded yet'));
  assert.equal(await first.locator('canvas').count(),0);assert.equal(await first.locator('.context-placeholder[aria-busy=false]').count(),9);
  assert.deepEqual(errors,[]);
  console.log('BTC Context loading: slow load, timeout, HTTP/invalid payload, offline/reconnect, retry, canvas/range retention, frame replacement and mobile fit passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
