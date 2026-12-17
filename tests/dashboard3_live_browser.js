const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5000/community/market-data/dashboard3');
  await page.waitForFunction(()=>document.querySelectorAll('.row-content canvas').length>=8,{},{timeout:90000});
  await page.locator('.open-bubbles').waitFor({timeout:60000});
  await page.screenshot({path:'reports/ui-checks/dashboard3-live.png'});
  await page.locator('.open-bubbles').click();
  await page.locator('#bubble-ranks').selectOption('1001-1100');
  await page.waitForFunction(()=>document.querySelectorAll('#bubble-list a').length>0);
  const markets=await page.locator('#bubble-list a').count();
  await page.screenshot({path:'reports/ui-checks/dashboard3-bubbles-live.png'});
  await page.keyboard.press('Escape');
  await page.locator('.workspace-row .real-chart-link').first().click();
  const frame=page.frameLocator('.native-chart-frame');
  await frame.locator('#chart-grid .pane').first().waitFor({timeout:60000});
  assert.equal(await frame.locator('#chart-count').inputValue(),'1');
  await frame.locator('.indicator-button').first().waitFor();
  await page.screenshot({path:'reports/ui-checks/dashboard3-native-live.png'});
  await page.locator('#row-dialog-close').click();await page.waitForFunction(()=>!document.querySelector('#row-dialog').open);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,liveMarketsIn1001To1100:markets,nativeChartCount:1}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
