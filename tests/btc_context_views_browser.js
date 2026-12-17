const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const KEY='zgua-btc-context-views-v1',NOW=Math.floor(Date.now()/1000),IDS=['price','oi','oi-change','pressure','liquidations','cvd','vwap','funding','basis'];
function fixture(frame,shift){
 const step={'15m':900,'1h':3600,'4h':14400}[frame],count=frame==='4h'?12:36,end=Math.floor((NOW-120)/step)*step-(3-shift)*step;
 return {frame,asOf:NOW,source:'Bybit',symbol:'BTCUSDT',displayOnly:true,warnings:[],positioning:[],positioningStale:false,events:[],
  panels:IDS.map(id=>({id,name:id,unit:'USDT',interval:frame,updated:NOW,stale:false,reportedEvents:0,completeBuckets:0,partialBuckets:0,warnings:[],series:[{name:id,data:Array.from({length:count},(_,i)=>({time:end-(count-1-i)*step,value:65000+i}))}]}))};
}
async function ready(page){await page.waitForFunction(()=>document.querySelector('#context-request')?.dataset.state==='ready');await page.waitForTimeout(150);}
async function view(page,id){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));return page.evaluate(id=>window.BtcContextViews.timeWindow(window.__viewCharts.get(id).timeScale().getVisibleLogicalRange(),window.__viewTimes.get(id)),id);}
function same(actual,expected){assert(Math.abs(actual.from-expected.from)<1&&Math.abs(actual.to-expected.to)<1,JSON.stringify({actual,expected}));}
async function choose(page,id,from,to,persist=true){
 await page.evaluate(({id,from,to})=>{document.querySelector(`[data-id="${id}"] .context-chart`).dispatchEvent(new WheelEvent('wheel',{deltaY:0,bubbles:true}));window.__viewCharts.get(id).timeScale().setVisibleLogicalRange({from,to});},{id,from,to});
 await page.waitForFunction(({id,from,to})=>{const r=window.__viewCharts.get(id).timeScale().getVisibleLogicalRange();return r&&Math.abs(r.from-from)<.01&&Math.abs(r.to-to)<.01;},{id,from,to});
 if(persist)try{await page.waitForFunction(({key,id})=>{const saved=JSON.parse(localStorage.getItem(key)),frame=document.querySelector('#context-frames [aria-pressed=true]').dataset.frame,entry=saved?.frames[frame],r=document.querySelector('#context-sync').checked?entry?.sync:entry?.panels[id],actual=window.BtcContextViews.timeWindow(window.__viewCharts.get(id).timeScale().getVisibleLogicalRange(),window.__viewTimes.get(id));return r&&actual&&Math.abs(r.from-actual.from)<1&&Math.abs(r.to-actual.to)<1;},{key:KEY,id});}catch(error){console.error('Saved view diagnostic',JSON.stringify(await page.evaluate(key=>({stored:JSON.parse(localStorage.getItem(key)),sync:document.querySelector('#context-sync').checked,ranges:[...window.__viewCharts].map(([id,c])=>({id,logical:c.timeScale().getVisibleLogicalRange(),time:c.timeScale().getVisibleRange()}))}),KEY)));throw error;}else await page.waitForTimeout(300);return view(page,id);
}
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await context.addInitScript(()=>{let lib;window.__viewCharts=new Map();window.__viewTimes=new Map();Object.defineProperty(window,'LightweightCharts',{get:()=>lib,set:value=>{lib={...value,createChart:(host,opts)=>{const chart=value.createChart(host,opts),id=host.closest('[data-id]').dataset.id;window.__viewCharts.set(id,chart);const add=chart.addSeries.bind(chart);chart.addSeries=(...args)=>{const s=add(...args),set=s.setData.bind(s);s.setData=data=>{window.__viewTimes.set(id,data.map(p=>p.time));return set(data);};return s;};return chart;}};}});});
  let shift=0,requests=0;
  await context.route('**/api/market-data/btc-context?*',r=>{requests++;return r.fulfill({json:fixture(new URL(r.request().url()).searchParams.get('interval'),shift)});});
  await context.route('**/dashboard',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Navigation fixture</title><a href="/btc-context">BTC Context</a>'}));
  await page.goto('http://127.0.0.1:5001/btc-context?timeframe=1h');await ready(page);
  const price=await choose(page,'price',8,16),oi=await choose(page,'oi',10,20);
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);same(saved.frames['1h'].panels.price,price);same(saved.frames['1h'].panels.oi,oi);
  await page.locator('#context-layout summary').click();await page.locator('[data-panel="oi"]').uncheck();await page.waitForTimeout(150);same(await view(page,'price'),price);
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));same(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).frames['1h'].panels.oi,KEY),oi);
  await page.locator('[data-panel="oi"]').check();await page.waitForTimeout(150);same(await view(page,'oi'),oi);
  await page.reload();await ready(page);same(await view(page,'price'),price);same(await view(page,'oi'),oi);
  shift=2;await page.locator('#context-refresh').click();await ready(page);same(await view(page,'price'),price);same(await view(page,'oi'),oi);
  await page.locator('[data-frame="4h"]').click();await ready(page);const four=await choose(page,'price',3,7);
  await page.locator('[data-frame="1h"]').click();await ready(page);same(await view(page,'price'),price);
  await page.locator('#context-sync').check();await page.waitForTimeout(250);
  const synced=await choose(page,'price',6,12);same(await view(page,'oi'),synced);
  await page.reload();await ready(page);assert(await page.locator('#context-sync').isChecked());same(await view(page,'oi'),synced);
  await page.locator('#context-sync').uncheck();await page.waitForTimeout(250);same(await view(page,'price'),price);same(await view(page,'oi'),oi);
  const beforeReset=requests;await page.locator('#context-reset-view').click();await page.waitForTimeout(250);
  const reset=await view(page,'price');assert(reset.to-reset.from>price.to-price.from);assert.equal(requests,beforeReset);assert(!(await page.locator('#context-sync').isChecked()));
  await page.locator('[data-frame="4h"]').click();await ready(page);same(await view(page,'price'),four);
  await page.locator('[data-frame="1h"]').click();await ready(page);same(await view(page,'price'),reset);
  // pagehide persists the latest gesture even before its debounce finishes.
  await page.evaluate(()=>{document.querySelector('[data-id="price"] .context-chart').dispatchEvent(new WheelEvent('wheel',{deltaY:0,bubbles:true}));window.__viewCharts.get('price').timeScale().setVisibleLogicalRange({from:5,to:13});});
  await page.waitForTimeout(50);const quick=await view(page,'price');await page.goto('http://127.0.0.1:5001/dashboard');await page.goBack();await ready(page);same(await view(page,'price'),quick);
  fs.mkdirSync('reports/ui-checks',{recursive:true});await page.screenshot({path:'reports/ui-checks/btc-context-saved-view-desktop.png'});
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(250);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'reports/ui-checks/btc-context-saved-view-mobile.png'});
  // Blocked storage must not prevent navigation, chart loading or reset.
  const blocked=await context.newPage();blocked.on('pageerror',e=>errors.push(e.message));
  await blocked.addInitScript(()=>{Storage.prototype.setItem=function(){throw new DOMException('blocked','SecurityError');};});
  await blocked.goto('http://127.0.0.1:5001/btc-context?timeframe=1h');await ready(blocked);const blockedPrice=await choose(blocked,'price',4,12,false);
  assert((await blocked.locator('#context-preferences-status').textContent()).includes('storage unavailable'));
  await blocked.locator('[data-frame="4h"]').click();await ready(blocked);await choose(blocked,'price',2,6,false);
  await blocked.locator('[data-frame="1h"]').click();await ready(blocked);same(await view(blocked,'price'),blockedPrice);
  await blocked.locator('#context-reset-view').click();await page.waitForTimeout(150);
  assert.deepEqual(errors,[]);
  console.log('BTC Context saved views: per-panel/frame, reload/navigation, rolling data, hide/show, separate sync, reset, blocked storage and mobile fit passed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
