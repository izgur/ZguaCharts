const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1050}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   let lib;Object.defineProperty(window,'LightweightCharts',{configurable:true,get:()=>lib,set:value=>{
    lib={...value,createChart:(host,opts)=>{const chart=value.createChart(host,opts);(window.__contextCharts||=[]).push(chart);return chart;}};
   }});
  });
  await page.goto('http://127.0.0.1:5001/btc-context');
  await page.waitForFunction(()=>document.querySelectorAll('.context-panel').length===9&&document.querySelectorAll('canvas').length>2);
  assert(!(await page.locator('#context-sync').isChecked()));
  assert.strictEqual(await page.locator('.context-panel').count(),9);
  assert(await page.locator('#context-positioning tr').count()>0);
  assert(await page.locator('#context-events tr').count()>0);
  const anchor=new Date(Date.now()-6*3600000).toISOString().slice(0,16);
  await page.locator('#context-anchor').fill(anchor);
  const anchored=page.waitForResponse(r=>r.url().includes('/api/market-data/btc-context?')&&r.url().includes('&anchor='));
  await page.locator('#context-anchor-apply').click();
  assert.strictEqual((await anchored).status(),200);
  await page.waitForFunction(()=>!document.getElementById('context-refresh').disabled);
  const cleared=page.waitForResponse(r=>r.url().includes('/api/market-data/btc-context?')&&!r.url().includes('&anchor='));
  await page.locator('#context-anchor-clear').click();await cleared;
  await page.waitForFunction(()=>!document.getElementById('context-refresh').disabled);
  assert((await page.locator('[data-id="liquidations"] details:not(.context-values)').textContent()).includes('bankruptcy price'));
  await page.locator('#context-sync').check();
  await page.waitForTimeout(300);
  const ranges=await page.evaluate(()=>window.__contextCharts.map(c=>c.timeScale().getVisibleLogicalRange()).filter(Boolean));
  for(const r of ranges)assert(Math.abs(r.from-ranges[0].from)<.01&&Math.abs(r.to-ranges[0].to)<.01,'Synchronized ranges differ: '+JSON.stringify(ranges));
  await page.locator('#context-sync').uncheck();
  const before=await page.locator('canvas').first().elementHandle();
  await page.locator('#context-refresh').click();
  await page.waitForFunction(()=>!document.getElementById('context-refresh').disabled);
  assert(await before.evaluate(e=>e.isConnected),'Refresh replaced chart canvas');
  fs.mkdirSync('reports/ui-checks',{recursive:true});
  await page.screenshot({path:'reports/ui-checks/btc-context-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(300);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile overflow');
  await page.screenshot({path:'reports/ui-checks/btc-context-mobile.png',fullPage:true});
  await page.locator('[data-frame="15m"]').click();
  await page.waitForFunction(()=>!document.getElementById('context-refresh').disabled);
  assert((await page.locator('#context-charts').getAttribute('href')).includes('timeframe=15m'));
  assert.deepStrictEqual(errors,[]);
  const fixture=await browser.newPage({viewport:{width:1200,height:800}});
  await fixture.addInitScript(()=>{
   let lib;window.__histograms=[];window.__cvdSegments=[];
   Object.defineProperty(window,'LightweightCharts',{configurable:true,get:()=>lib,set:value=>{
    lib={...value,createChart:(host,opts)=>{
     const chart=value.createChart(host,opts),add=chart.addSeries.bind(chart);
     chart.addSeries=(type,options)=>{const series=add(type,options);
      if(type===value.HistogramSeries){const record={color:options.color,data:[]};window.__histograms.push(record);
       const set=series.setData.bind(series);series.setData=data=>{record.data=data;return set(data);};}
      if(host.closest('[data-id="cvd"]')){const record={data:[]};window.__cvdSegments.push(record);
       const set=series.setData.bind(series);series.setData=data=>{record.data=data.filter(p=>p.value!==undefined);return set(data);};}
      return series;};return chart;}};
   }});
  });
  await fixture.route('**/api/market-data/btc-context?*',async route=>{
   const response=await route.fetch(),data=await response.json(),panel=data.panels.find(p=>p.id==='liquidations');
   const t=Math.floor(data.asOf/3600)*3600-7200;
   Object.assign(panel,{stale:false,reportedEvents:3,completeBuckets:2,partialBuckets:0});
   panel.series[0].data=[{time:t,value:-40000},{time:t+3600,value:-10000}];
   panel.series[1].data=[{time:t,value:20000},{time:t+3600,value:30000}];
   data.panels.find(p=>p.id==='cvd').series=[{name:'Spot CVD',data:[{time:t,value:100,breakBefore:true},{time:t+3600,value:200},{time:t+7200,value:-50,breakBefore:true}]}];
   await route.fulfill({json:data});
  });
  await fixture.goto('http://127.0.0.1:5001/btc-context');
  await fixture.waitForFunction(()=>window.__histograms.length===2&&window.__histograms.every(s=>s.data.length===2));
  const bars=await fixture.evaluate(()=>window.__histograms);
  assert(bars[0].data.every(p=>p.value<0));assert(bars[1].data.every(p=>p.value>0));
  assert.strictEqual(bars[0].color,'#f17d92');assert.strictEqual(bars[1].color,'#73bcf3');
  const segments=await fixture.evaluate(()=>window.__cvdSegments.map(s=>s.data.map(p=>p.value)));
  assert.deepStrictEqual(segments,[[100,200],[-50]],'CVD reset must use separate plotted series');
  await fixture.waitForTimeout(150);
  const painted=await fixture.locator('[data-id="liquidations"] canvas').first().evaluate(canvas=>{
   const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
   let red=0,blue=0;for(let i=0;i<pixels.length;i+=4){if(pixels[i]>180&&pixels[i+1]<160&&pixels[i+2]<180)red++;if(pixels[i+2]>170&&pixels[i]<160)blue++;}return {red,blue};
  });
  assert(painted.red>100&&painted.blue>100,'Histogram pixels must contain both colored sides');
  await fixture.locator('[data-id="liquidations"]').screenshot({path:'reports/ui-checks/btc-liquidations-fixture.png'});
  await fixture.close();
  console.log('BTC Context browser: live panels, optional sync, canvas reuse, mobile fit and interval switching passed');
  console.log('Isolated liquidation browser fixture: two histogram series, signed bars and distinct colors passed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
