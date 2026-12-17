const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:960}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:5000/charts');
    await page.waitForFunction(()=>typeof panes!=='undefined'&&panes[0]?.historyLoaded,{},{timeout:60000});
    const menu=page.locator('.brand-menu');
    await menu.locator('summary').hover();
    await page.waitForFunction(()=>document.querySelector('.brand-menu').open);
    for(const path of ['/community/market-data/dashboard2']) {
      await menu.locator(`a[href="${path}"]`).waitFor({state:'visible'});
    }
    assert.equal(await menu.locator('.tactic-navigation:visible').count(),0);
    await page.keyboard.press('Escape');
    assert.equal(await menu.getAttribute('open'),null);
    await menu.locator('summary').click();
    await page.waitForFunction(()=>document.querySelector('.brand-menu').open);
    await page.mouse.click(600,350);
    assert.equal(await menu.getAttribute('open'),null);
    assert.equal(await page.locator('.topbar > .header-count-control').count(),1);
    assert.equal(await page.locator('.topbar > #layout-menu').count(),1);
    assert.equal(await page.locator('.chart-corner-controls #layout-menu').count(),0);
    assert.equal(await page.locator('.chart-corner-controls #chart-count').count(),0);
    const liveChange=await page.evaluate(()=>{
      const p=panes[0],key=p.sourceSelect.value+':'+p.symbolSelect.value;
      watchlistQuotes.set(key,{price:110,change24h:{reference:100,value:10,percent:10}});
      updateTicker(p,120);
      return watchlistQuotes.get(key).change24h.percent;
    });
    assert.equal(liveChange,20,'A live Last update must recalculate %1d against the same reference');
    assert.equal(await page.locator('.chart-scale-toggle').first().textContent(),'Log');
    assert.equal(await page.locator('.chart-auto-button').first().textContent(),'Fit');
    assert.equal(await page.locator('.chart-now-button svg').first().count(),1);
    const fullscreen=page.locator('.chart-fullscreen-button').first();
    await fullscreen.click();
    assert.equal(await fullscreen.getAttribute('aria-label'),'Exit fullscreen');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.querySelector('.chart-stack').classList.contains('chart-focus'));
    assert.equal(await fullscreen.getAttribute('aria-label'),'Fullscreen chart');
    await page.selectOption('#chart-count','2');
    await page.waitForFunction(()=>panes.length===2);
    await page.locator('.chart-context').nth(1).click();
    assert.equal(await page.locator('.topbar > .header-count-control').count(),1);
    await page.selectOption('#chart-count','1');
    await page.waitForFunction(()=>panes.length===1);
    await page.waitForFunction(()=>panes[0]?.historyLoaded,{},{timeout:60000});
    await page.screenshot({path:'reports/ui-checks/chart-header-desktop.png'});
    await page.setViewportSize({width:390,height:844});
    await menu.locator('summary').click();
    await page.waitForFunction(()=>document.querySelector('.brand-menu').open);
    const bounds=await menu.locator('nav').boundingBox();
    assert(bounds.x>=0&&bounds.x+bounds.width<=390,'Logo menu must fit the mobile viewport');
    assert(await menu.locator('strong').evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'The menu must be above chart labels');
    await page.screenshot({path:'reports/ui-checks/chart-header-mobile.png'});
    await page.goto('http://127.0.0.1:5000/community/market-data/dashboard2');
    await page.waitForFunction(()=>typeof document.querySelector('#workspace-logo').onclick==='function',{},{timeout:60000});
    await page.locator('#workspace-logo').click();
    for(const path of ['/community/market-data/dashboard2','/charts']) {
      await page.locator(`#workspace-menu a[href="${path}"]`).waitFor({state:'visible'});
    }
    assert.deepEqual(errors,[]);
    assert.equal(await page.locator('a[href="/community/market-data/dashboard"]').count(),0);
    await page.goto('http://127.0.0.1:5000/');
    assert(page.url().endsWith('/community/market-data/dashboard2'));
    await page.goto('http://127.0.0.1:5000/community/market-data/dashboard');
    assert(page.url().endsWith('/community/market-data/dashboard2'));
    for(const path of ['/community/market-data','/community/library/indicators','/community/library/patterns']) {
      await page.goto('http://127.0.0.1:5000'+path);
      const siteMenu=page.locator('details.zgua-site-menu');
      await siteMenu.locator('summary').click();
      await siteMenu.locator('a[href="/community/market-data/dashboard2"]').waitFor({state:'visible'});
      const menuBox=await siteMenu.locator('nav').boundingBox();
      assert(menuBox.x>=0&&menuBox.x+menuBox.width<=390,'Shared menu must fit mobile');
      const lastLink=await siteMenu.locator('nav>a').last().boundingBox();
      assert(lastLink.y+lastLink.height<=menuBox.y+menuBox.height,'All menu items must fit without clipping');
      await page.screenshot({path:'reports/ui-checks/shared-menu-'+path.split('/').at(-1)+'.png'});
      await page.keyboard.press('Escape');
      assert.equal(await siteMenu.getAttribute('open'),null);
    }
    console.log('Shared navigation, dashboard landing/legacy redirect, guest restrictions, shared layout controls, fullscreen and mobile menu passed.');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
