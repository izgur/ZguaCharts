const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1600,height:1000},timezoneId:'Europe/Ljubljana'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5000/community/market-data/dashboard2');
  await page.locator('.open-bubbles').waitFor({timeout:60000});
  assert.equal(await page.locator('.mover-entry').count(),20);
  await page.locator('.open-bubbles').click();
  await page.waitForTimeout(600);
  assert.equal(await page.locator('#bubble-list a').count(),200);
  const nonblank=()=>page.locator('#bubble-canvas').evaluate(c=>{const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let count=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i])count++;return count>5000;});
  assert(await nonblank());
  await page.screenshot({path:'reports/ui-checks/market-bubbles-live.png'});
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(500);
  assert(await nonblank());assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'reports/ui-checks/market-bubbles-mobile-live.png'});
  await page.locator('#bubbles-close').click();assert(!(await page.locator('#market-bubbles').evaluate(el=>el.open)));
  await page.setViewportSize({width:1600,height:1000});
  await page.goto('http://127.0.0.1:5000/community/market-data#metrics=funding&interval=1d&days=1825');
  await page.waitForFunction(()=>document.querySelector('[data-meta="funding"]')?.textContent.includes('1825 observations'),{},{timeout:60000});
  assert.equal(await page.locator('#auto-refresh,#refresh-data').count(),0);
  assert.equal(await page.locator('#market-days').inputValue(),'1825');
  await page.screenshot({path:'reports/ui-checks/funding-five-years-live.png'});
  assert.deepEqual(errors,[]);
  console.log('Real top-200 movers and bubbles passed desktop/mobile pixel checks; daily funding shows 1,825 observations over five years.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
