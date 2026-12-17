const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Europe/Ljubljana'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5000/community/market-data/dashboard2');
  await page.waitForFunction(()=>document.querySelectorAll('.metric-tile strong').length===8&&[...document.querySelectorAll('.metric-tile strong')].every(n=>!n.textContent.includes('—')),{},{timeout:90000});
  await page.waitForFunction(()=>document.querySelectorAll('.row-content canvas').length>=2,{},{timeout:90000});
  assert.equal(await page.locator('.ticker-item').count(),12);
  assert.equal(await page.locator('.ticker-item strong').filter({hasText:'—'}).count(),0);
  const nonblank=await page.locator('.row-content canvas').first().evaluate(canvas=>{const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let marks=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]>80||pixels[i+1]>90||pixels[i+2]>100)marks++;return marks>500;});assert(nonblank);
  await page.screenshot({path:'reports/ui-checks/market-workspace-live.png'});
  await page.locator('[data-metric-info="funding"]').first().hover();await page.locator('#workspace-info').waitFor();
  await page.waitForFunction(()=>!document.querySelector('#workspace-info [data-performance-status]').textContent.includes('Loading'),{},{timeout:60000});
  await page.screenshot({path:'reports/ui-checks/market-workspace-info-live.png'});
  await page.locator('[data-info-close]').click();
  await page.locator('.workspace-row [data-row-action="expand"]').first().click();
  await page.waitForTimeout(400);await page.screenshot({path:'reports/ui-checks/market-workspace-expanded-live.png'});
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#row-dialog').open);
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(150);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'reports/ui-checks/market-workspace-mobile-live.png'});
  await page.goto('about:blank');await page.goBack();
  await page.waitForFunction(()=>document.querySelector('.row-content canvas'),{},{timeout:60000});
  assert.equal(await page.locator('.ticker-item').count(),12);
  assert.deepEqual(errors,[]);
  console.log('Live Dashboard 2 passed: twelve collected prices, five real metrics, nonblank chart pixels, performance hover, expanded chart/Escape and mobile layout.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
