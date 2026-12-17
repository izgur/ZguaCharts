const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const now=Math.floor(Date.now()/1000),end=Math.floor((now-120)/3600)*3600,ids=['price','oi','oi-change','pressure','liquidations','cvd','vwap','funding','basis'];
const points=Array.from({length:16},(_,i)=>({time:end-(15-i)*3600,value:65000+i}));
const contextData={frame:'1h',asOf:now,symbol:'BTCUSDT',warnings:[],positioning:[],events:[],panels:ids.map(id=>({id,name:id,unit:'USDT',interval:'1h',updated:now,stale:false,reportedEvents:0,completeBuckets:0,partialBuckets:0,series:id==='pressure'?[{name:'Spot',data:points},{name:'Perpetual',data:points.map(p=>({...p,value:p.value+20}))}]:[{name:id,data:points}]}))};
function healthData(){return {asOf:now,workers:[{id:'spot',name:'Spot collector',process:'Verified',wrapper:false,status:'Stale',messageAt:now-1000,endsAt:now+86400,reconnects:2},{id:'shadow',name:'Shadow',process:'Unknown',status:'Unknown',messageAt:null,endsAt:null,reconnects:null}],publication:{state:'Publication stale',minute:now-1000,availableAt:now-900},coverage:{day:'2026-11-16',asOf:now,expectedMinutes:1440,counts:{Proven:1420,Partial:10,Absent:10},gapGroups:4,disagreements:2,verifiedDisagreements:2,warnings:[]},schedule:[{name:'Original validation',from:1795478400,to:1797292800,state:'Locked',policy:'Locked until December 15 UTC'}],authorizationVerified:true,collectionEnd:1798671600,audit:{state:'Observing',process:'Verified',samples:10,endsAt:now+3600,findings:{state:'Final review pending'}},limitations:['Process identity is separate from message freshness and publication integrity.']};}
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{let lib;window.__healthCharts=new Map();window.__pressureStyles=[];Object.defineProperty(window,'LightweightCharts',{get:()=>lib,set:value=>{lib={...value,createChart:(host,options)=>{const c=value.createChart(host,options);window.__healthCharts.set(host.closest('[data-id]').dataset.id,c);const add=c.addSeries.bind(c);c.addSeries=(type,opts)=>{if(host.closest('[data-id]').dataset.id==='pressure')window.__pressureStyles.push(opts.lineStyle);return add(type,opts);};return c;}};}});});
  let healthRequests=0,fail=false;
  await page.route('**/api/market-data/btc-context?*',r=>r.fulfill({json:contextData}));
  await page.route('**/api/market-data/btc-context/health',r=>{healthRequests++;return r.fulfill(fail?{status:503,json:{error:'Health evidence unavailable'}}:{json:healthData()});});
  await page.route('**/api/market-data/btc-context/quality?*',r=>r.fulfill({json:{asOf:now,expectedMinutes:1,warnings:[],knownAuditDays:[],counts:{Absent:1},publicationDelaySeconds:{p95:null},disagreements:[],gaps:[],gapGroups:0}}));
  await page.goto('http://127.0.0.1:5001/btc-context?timeframe=1h');await page.waitForFunction(()=>document.querySelector('#context-request').dataset.state==='ready');
  assert.equal(healthRequests,0,'Health must remain lazy while collapsed');
  await page.keyboard.press('Tab');assert(await page.locator('.context-skip').evaluate(e=>e===document.activeElement));await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>document.activeElement.id),'context-main');
  await page.locator('#context-health>summary').focus();await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#health-workers tr'));
  assert.equal(healthRequests,1);const row=await page.locator('#health-workers tr').first().textContent();assert(row.includes('Verified')&&row.includes('Stale'));
  assert((await page.locator('#health-workers tr').nth(1).textContent()).includes('Unknown'));
  assert((await page.locator('#health-schedule').textContent()).includes('Locked'));
  assert((await page.locator('#health-coverage').textContent()).includes('2026-11-16'));
  assert((await page.locator('#health-publication').textContent()).includes('original record not verified'));
  fail=true;await page.locator('#health-refresh').click();await page.waitForFunction(()=>document.querySelector('#health-status').textContent.includes('previous snapshot retained'));assert.equal(await page.locator('#health-workers tr').count(),2);
  fail=false;await page.locator('#health-refresh').click();await page.waitForFunction(()=>document.querySelector('#health-status').textContent.startsWith('As of'));
  const styles=await page.evaluate(()=>window.__pressureStyles);assert.deepEqual(styles,[0,2]);
  assert.equal(await page.evaluate(()=>window.__healthCharts.get('pressure').options().kineticScroll.touch),false);
  assert.equal(await page.locator('[data-id=pressure] .context-legend [data-pattern=dashed]').count(),1);
  assert.equal(await page.locator('[data-id=pressure] .context-chart').getAttribute('role'),'img');
  await page.locator('#context-jump').selectOption('oi');assert.equal(await page.evaluate(()=>document.activeElement.dataset.id),'oi');
  await page.locator('[data-id=oi] .context-values>summary').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('[data-id=oi] .context-values tbody tr').count(),12);
  assert((await page.locator('[data-id=oi] .context-values caption').textContent()).includes('UTC'));
  await page.locator('[data-frame="15m"]').focus();await page.keyboard.press('ArrowRight');assert.equal(await page.evaluate(()=>document.activeElement.dataset.frame),'1h');
  await page.locator('#health-inspect').click();assert.equal(await page.locator('#context-quality').getAttribute('open'),'');assert(await page.locator('#context-quality>summary').evaluate(e=>e===document.activeElement));
  await page.locator('#context-health>summary').scrollIntoViewIfNeeded();fs.mkdirSync('reports/ui-checks',{recursive:true});await page.screenshot({path:'reports/ui-checks/btc-context-health-desktop.png'});
  await page.setViewportSize({width:390,height:844});await page.locator('#context-health>summary').scrollIntoViewIfNeeded();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'reports/ui-checks/btc-context-health-mobile.png'});
  await page.evaluate(()=>{const b=document.querySelector('#context-refresh');b.disabled=true;});assert.equal(await page.locator('#context-refresh svg').evaluate(e=>getComputedStyle(e).animationName),'none');
  assert.deepEqual(errors,[]);console.log('BTC health/accessibility: lazy reads, process/data separation, dated evidence, locked schedule, retry retention, keyboard, recent tables, line patterns, reduced motion and mobile fit passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
