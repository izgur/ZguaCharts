const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:5000/community/market-data/dashboard2');
  await page.locator('#workspace-search').waitFor();
  await page.locator('#search-exchange').selectOption('binance');
  await page.locator('#workspace-search').fill('ETH/BTC');
  await page.locator('[data-search-row="ETHBTC"]').waitFor({timeout:60000});
  assert(await page.locator('[data-search-pin="ETHBTC"][data-source="binance"]').count());
  await page.locator('[data-search-pin="ETHBTC"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-symbol-info="ETHBTC"] strong')?.textContent!=='—'&&document.querySelector('[data-symbol-info="ETHBTC"] strong'),{},{timeout:60000});
  assert((await page.locator('[data-symbol-info="ETHBTC"]').getAttribute('href')).includes('source=binance'));
  await page.locator('[data-search-row="ETHBTC"]').click();
  const row=page.locator('.workspace-row').last();await row.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>{const r=[...document.querySelectorAll('.workspace-row')].at(-1);return r.querySelector('.row-legend b')?.textContent.trim().endsWith('BTC')&&r.querySelector('.row-legend a')?.textContent.includes('binance');},{},{timeout:60000});
  assert(!(await row.locator('.row-legend').textContent()).includes(' USDT'));
  assert(await row.locator('.row-chart canvas').count());
  await page.screenshot({path:'reports/ui-checks/ethbtc-workspace-live.png'});
  await page.locator('#workspace-search').fill('BTC dominance');
  await page.locator('[data-search-dataset="btcd"]').waitFor();
  await page.locator('[data-search-dataset="btcd"]').click();
  await page.locator('.workspace-row').last().scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>[...document.querySelectorAll('.workspace-row')].at(-1).querySelector('.row-legend')?.textContent.toLowerCase().includes('coingecko'),{},{timeout:60000});
  assert(await page.locator('.workspace-row').last().locator('.row-chart canvas').count());
  await page.screenshot({path:'reports/ui-checks/btc-dominance-workspace-live.png'});
  assert.deepEqual(errors,[]);
  console.log('Real ETH/BTC search, cross-pair pin control, BTC quote units, rendered pair chart and collected BTC dominance panel passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
