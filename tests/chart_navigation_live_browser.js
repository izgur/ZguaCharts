const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Europe/Ljubljana'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{if(!sessionStorage.getItem('seeded-navigation')){localStorage.setItem('tvk-dashboard-state',JSON.stringify({count:1,panes:[{source:'bybit',symbol:'BTCUSDT',timeframe:'5m'}]}));localStorage.setItem('zgua-default-chart-layout-v2','done');sessionStorage.setItem('seeded-navigation','1');}});
  await page.goto('http://127.0.0.1:5000/charts?source=bybit&symbol=TRXUSDT&timeframe=1h');
  await page.waitForFunction(()=>typeof panes!=='undefined'&&panes[0]?.historyLoaded,{},{timeout:60000});
  assert.equal(await page.locator('.active-chart .symbol-select').inputValue(),'TRXUSDT');
  assert.equal(await page.locator('.active-chart .timeframe-select').inputValue(),'1h');
  const local=await page.evaluate(()=>panes[0].chart.options().timeScale.tickMarkFormatter(Date.parse('2026-10-15T19:25:00Z')/1000,LightweightCharts.TickMarkType.Time));
  assert.equal(local,'21:25');
  const fresh=await page.evaluate(async()=>{const pane=panes[0];config.chart_signal_strategies.push({id:'test-fresh-timing',strategy:'RelativeStrengthFreshV3',label:'Fresh V3 test',params:{}});pane.presetSelect.add(new Option('Fresh V3 test','test-fresh-timing'));pane.presetSelect.value='test-fresh-timing';pane.timeframeSelect.value='5m';await renderSelectedStrategy(pane,pane.requestId);return {status:pane.strategySummary.status,message:pane.strategySummary.message};});
  assert.equal(fresh.status,'unsupported');assert(fresh.message.includes('15m'));assert(!fresh.message.includes('at Object.run'));
  await page.screenshot({path:'reports/ui-checks/trx-local-time-fresh-guidance.png'});
  assert.deepEqual(errors,[]);
  console.log('TRX deep link overrides saved BTC/5m; chart uses Ljubljana time; unsupported FreshV3 is explained without a backtest error.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
