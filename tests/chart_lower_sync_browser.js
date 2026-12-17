const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
  const page=await browser.newPage({viewport:{width:1536,height:960}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{localStorage.setItem('tvk-dashboard-state',JSON.stringify({count:1,panes:[{source:'bybit',symbol:'BTCUSDT',timeframe:'4h',indicators:['rsi']}]}));localStorage.setItem('zgua-default-chart-layout-v2','done');});
  await page.goto('http://127.0.0.1:5000/charts?source=bybit&symbol=BTCUSDT&timeframe=4h');
  await page.waitForFunction(()=>typeof panes!=='undefined'&&panes[0]?.indicatorCharts.length,{},{timeout:60000});
  const initial=await page.evaluate(()=>{
   const p=panes[0],before=currentVisibleLogicalRange(p.chart);
   p.indicatorCharts[0].chart.timeScale().setVisibleLogicalRange({from:0,to:100});
   return before;
  });
  await page.waitForTimeout(300);
  const settled=await page.evaluate(()=>({main:currentVisibleLogicalRange(panes[0].chart),lower:currentVisibleLogicalRange(panes[0].indicatorCharts[0].chart)}));
  assert(Math.abs(settled.main.from-initial.from)<.01,'A programmatic lower range must not move the main viewport');
  assert(Math.abs(settled.main.from-settled.lower.from)<.01,'A programmatic lower change must realign to the main viewport');
  const studyHost=page.locator('.active-chart .indicator-chart').first();
  const studyBounds=await studyHost.boundingBox();
  await page.mouse.move(studyBounds.x+studyBounds.width*.55,studyBounds.y+studyBounds.height*.6);
  await page.mouse.down();
  await page.mouse.move(studyBounds.x+studyBounds.width*.55-80,studyBounds.y+studyBounds.height*.6,{steps:8});
  await page.mouse.up();
  await page.waitForTimeout(700);
  const gesture=await page.evaluate(()=>({main:currentVisibleLogicalRange(panes[0].chart),lower:currentVisibleLogicalRange(panes[0].indicatorCharts[0].chart)}));
  assert(Math.abs(gesture.main.from-gesture.lower.from)<.01,'An actual lower-chart drag must synchronize');
  assert(Math.abs(gesture.main.from-settled.main.from)>.01,'Lower-chart dragging must still navigate the main chart');
  const styles=await page.evaluate(()=>['.chart-scale-toggle','.chart-auto-button'].map(selector=>{
   const el=document.querySelector(selector),s=getComputedStyle(el),r=el.getBoundingClientRect();
   return {y:r.y,height:r.height,width:r.width,font:s.font,color:s.color,background:s.backgroundColor,border:s.border,radius:s.borderRadius};
  }));
  assert.deepEqual(styles[0],styles[1],'Log and Fit must have identical alignment and base styles');
  const result=await page.evaluate(async()=>{
   const pane=panes[0];let mainEvents=0,studyEvents=0,blank=0,samples=0,maxDelta=0;
   pane.chart.timeScale().subscribeVisibleLogicalRangeChange(()=>mainEvents++);
   pane.indicatorCharts[0].chart.timeScale().subscribeVisibleLogicalRangeChange(()=>studyEvents++);
   const start=performance.now();
   await new Promise(resolve=>{function frame(){
    const canvas=pane.chartEl.querySelector('canvas'),pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let colored=0;
    for(let i=0;i<pixels.length;i+=4)if((pixels[i+1]>90&&pixels[i+1]>pixels[i]*1.3)||(pixels[i]>180&&pixels[i]>pixels[i+1]*1.3))colored++;
    if(!colored)blank++;samples++;
    const time=pane.candles.at(-20)?.time,a=pane.chart.timeScale().timeToCoordinate(time),b=pane.indicatorCharts[0]?.chart.timeScale().timeToCoordinate(time);
    if(a!==null&&b!==null)maxDelta=Math.max(maxDelta,Math.abs(a-b));
    if(performance.now()-start<10000)requestAnimationFrame(frame);else resolve();
   }requestAnimationFrame(frame);});
   return {mainEvents,studyEvents,blank,samples,maxDelta,range:pane.chart.timeScale().getVisibleLogicalRange()};
  });
  console.log(JSON.stringify(result));
  await page.screenshot({path:'reports/ui-checks/lower-sync-monitor.png'});
  assert.equal(result.blank,0,'Candles must never disappear with a synchronized lower study');
  assert(result.mainEvents<30,'An idle lower study must not feed back continuously into the main range');
  assert(result.maxDelta<2,'The synchronized time axes must stay aligned');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
