const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{localStorage.setItem('tvk-dashboard-state',JSON.stringify({count:1,panes:[{source:'bybit',symbol:'BTCUSDT',timeframe:'4h',indicators:['rsi']}]}));localStorage.setItem('zgua-default-chart-layout-v2','done');});
  await page.goto('http://127.0.0.1:5000/charts?source=bybit&symbol=BTCUSDT&timeframe=4h');
  await page.waitForFunction(()=>typeof panes!=='undefined'&&panes[0]?.indicatorCharts.length,{},{timeout:60000});
  await page.evaluate(()=>{window.studyReference=panes[0].indicatorCharts[0];window.studyCanvas=studyReference.element.querySelector('canvas');});
  for(let i=0;i<3;i++){
   await page.locator('.active-chart .chart-auto-button').click();
   await page.waitForTimeout(500);
   const state=await page.evaluate(async()=>{const p=panes[0],before=p.chart.priceScale('right').getVisibleRange();await renderIndicators(p,p.requestId);freezeLivePriceScale(p);p.series.update(p.candles.at(-1));return {before,after:p.chart.priceScale('right').getVisibleRange(),candles:p.series.data().length};});
   console.log(JSON.stringify(state));
   assert(state.after&&Number.isFinite(state.after.from)&&Number.isFinite(state.after.to));
   assert(state.after.to>state.after.from);assert(state.candles>=2000);
   assert(Math.abs(state.after.from-state.before.from)<.00001);
   assert(Math.abs(state.after.to-state.before.to)<.00001);
   assert(await page.evaluate(()=>panes[0].indicatorCharts[0]===window.studyReference&&window.studyCanvas.isConnected),'Refresh reuses lower chart and canvas');
  }
  await page.waitForTimeout(3000);await page.screenshot({path:'reports/ui-checks/chart-autofit-live.png'});
  const pixels=await page.locator('.active-chart .chart canvas').first().evaluate(c=>{let n=0;const p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=0;i<p.length;i+=4)if(p[i+1]>90&&p[i+1]>p[i]*1.3&&p[i+1]>p[i+2]*1.1)n++;return n;});
  assert(pixels>100,'Main candles remain visible after indicator and live updates');
  await page.waitForFunction(()=>!panes[0].olderHistoryLoading);
  await page.route('**/api/indicators?*',async route=>{const response=await route.fetch();await new Promise(resolve=>setTimeout(resolve,1200));await route.fulfill({response});});
  await page.evaluate(()=>{window.previousCandleCount=panes[0].candles.length;window.historyPending=loadOlderChartHistory(panes[0]);});
  await page.waitForFunction(()=>panes[0].olderHistoryLoading&&panes[0].series.data().length>window.previousCandleCount);
  const pendingAlignment=await page.evaluate(()=>{const p=panes[0],time=p.candles.at(-100).time;return {delta:Math.abs(p.chart.timeScale().timeToCoordinate(time)-p.indicatorCharts[0].chart.timeScale().timeToCoordinate(time)),same:p.indicatorCharts[0]===studyReference};});
  assert(pendingAlignment.same&&pendingAlignment.delta<2,'History prepend stays aligned while recalculation is delayed');
  await page.evaluate(()=>window.historyPending);
  const alignment=await page.evaluate(()=>{const p=panes[0],last=p.candles.at(-1),time=last.time+14400;mergeLiveCandle(p,{...last,time});p.series.update({...last,time});const range=p.chart.timeScale().getVisibleLogicalRange();syncPaneTimeRange(p,{type:'logical',range},p.chart);return {main:p.chart.timeScale().timeToCoordinate(last.time),lower:p.indicatorCharts[0].chart.timeScale().timeToCoordinate(last.time)};});
  assert(Math.abs(alignment.main-alignment.lower)<2,'New candle appends matching indicator whitespace immediately');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
