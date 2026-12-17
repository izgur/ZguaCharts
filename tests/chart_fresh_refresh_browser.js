const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const result=JSON.parse(fs.readFileSync('reports/ui-checks/fresh-btc4h-repro.json','utf8'));
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1700,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const profile={'tvk-dashboard-state':JSON.stringify({count:1,panes:[{source:'bybit',symbol:'BTCUSDT',timeframe:'4h',signalStrategy:'research_RelativeStrengthFreshV3',indicators:['rsi']}]}),'zgua-default-chart-layout-v2':'done','zgua-ui-preferences':JSON.stringify({progressiveLoading:true,watchColumns:['last']})};
  await page.route('**/api/account/**',route=>route.fulfill({json:{user:{id:'refresh-fixture',role:'admin',name:'Browser regression'},profile,csrf:'test-only',revision:0,ok:true}}));
  await page.route('**/api/config',async route=>{const response=await route.fetch(),config=await response.json();config.chart_signal_strategies.push({id:'research_RelativeStrengthFreshV3',label:'RelativeStrengthFreshV3 (research)',strategy:'RelativeStrengthFreshV3',params:{}});await route.fulfill({json:config});});
  await page.route('**/api/backtest/run-custom',route=>route.fulfill({json:result}));
  await page.addInitScript(()=>{localStorage.setItem('account:refresh-fixture:tvk-dashboard-state',JSON.stringify({count:1,panes:[{source:'bybit',symbol:'BTCUSDT',timeframe:'4h',signalStrategy:'research_RelativeStrengthFreshV3',indicators:['rsi']}]}));localStorage.setItem('account:refresh-fixture:zgua-default-chart-layout-v2','done');localStorage.setItem('account:refresh-fixture:zgua-ui-preferences',JSON.stringify({progressiveLoading:true,watchColumns:['last']}));});
  await page.goto('http://127.0.0.1:5000/charts?source=bybit&symbol=BTCUSDT&timeframe=4h');
  await page.waitForFunction(()=>typeof panes!=='undefined'&&panes[0]?.strategySummary?.completedTrades>0&&panes[0]?.indicatorCharts.length,{},{timeout:60000});
  await page.evaluate(()=>{
   window.refreshMonitor={samples:0,blank:0,min:Infinity,active:true,study:panes[0].indicatorCharts[0]};
   function sample(){const m=refreshMonitor;if(!m.active)return;const c=panes[0].chartEl.querySelector('canvas');let hits=0;if(c){const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=0;i<data.length;i+=16)if((data[i+1]>130&&data[i]<80&&data[i+2]>80)||(data[i]>200&&data[i+1]<140&&data[i+2]<170))hits++;}m.samples++;m.min=Math.min(m.min,hits);if(hits<4)m.blank++;requestAnimationFrame(sample);}requestAnimationFrame(sample);
  });
  for(let i=0;i<6;i++){
   await page.evaluate(async()=>{const p=panes[0];await renderSelectedStrategy(p,p.requestId,{silent:true});await renderIndicators(p,p.requestId);});
   await page.waitForTimeout(400);
  }
  await page.waitForTimeout(3000);
  const report=await page.evaluate(()=>{refreshMonitor.active=false;return {samples:refreshMonitor.samples,blank:refreshMonitor.blank,min:refreshMonitor.min,same:refreshMonitor.study===panes[0].indicatorCharts[0],trades:panes[0].strategySummary.completedTrades,lazy:Object.hasOwn(uiPrefs,'progressiveLoading')};});
  console.log(JSON.stringify(report));assert(report.samples>20);assert.equal(report.blank,0);assert(report.same);assert(report.trades>0);assert.equal(report.lazy,false);
  await page.screenshot({path:'reports/ui-checks/fresh-refresh-monitor.png'});
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
