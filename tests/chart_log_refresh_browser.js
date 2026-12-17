const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});try{
 const page=await browser.newPage({viewport:{width:1536,height:960},deviceScaleFactor:1.25});
 await page.addInitScript(()=>{localStorage.setItem('tvk-dashboard-state',JSON.stringify({count:1,panes:[{source:'bybit',symbol:'BTCUSDT',timeframe:'4h',indicators:['rsi']}]}));localStorage.setItem('zgua-default-chart-layout-v2','done');});
 await page.goto('http://127.0.0.1:5000/charts');
 await page.waitForFunction(()=>typeof panes!=='undefined'&&panes[0]?.indicatorCharts.length,{},{timeout:60000});
 for(const log of [false,true]){
  await page.evaluate(log=>{const p=panes[0];p.logarithmicScale=log;applyPanePriceScale(p);},log);
  await page.locator('.active-chart .chart-auto-button').click();
  await page.waitForTimeout(150);
  assert(await page.evaluate(()=>validPriceRange(panes[0].chart.priceScale('right').getVisibleRange())),'Fit must never produce an invalid logarithmic range');
  const states=[];
  for(let i=0;i<4;i++)states.push(await page.evaluate(async()=>{const p=panes[0],before=p.chart.priceScale('right').getVisibleRange();await renderIndicators(p,p.requestId);freezeLivePriceScale(p);p.series.update(p.candles.at(-1));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const c=p.chartEl.querySelector('canvas'),v=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let j=0;j<v.length;j+=4)if(v[j+1]>90&&v[j+1]>v[j]*1.3)n++;return{before,after:p.chart.priceScale('right').getVisibleRange(),pixels:n};}));
  console.log(JSON.stringify({log,states}));assert(states.every(s=>s.pixels>100));
  const monitor=await page.evaluate(async()=>{
   const p=panes[0],start=performance.now();let frames=0,invalid=0,blank=0;
   return new Promise(resolve=>{function frame(){
    freezeLivePriceScale(p);p.series.update(p.candles.at(-1));
    if(!validPriceRange(p.chart.priceScale('right').getVisibleRange()))invalid++;
    const c=p.chartEl.querySelector('canvas'),v=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let count=0;
    for(let j=0;j<v.length;j+=4)if(v[j+1]>90&&v[j+1]>v[j]*1.3)count++;
    if(count<100)blank++;frames++;
    if(performance.now()-start<3000)requestAnimationFrame(frame);else resolve({frames,invalid,blank});
   }requestAnimationFrame(frame);});
  });
  console.log(JSON.stringify({log,monitor}));assert.equal(monitor.invalid,0);assert.equal(monitor.blank,0);
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
