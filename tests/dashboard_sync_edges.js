const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {defaultWorkspace}=require('../static/market-workspace3');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:900}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const workspace=defaultWorkspace();workspace.sidebar=[];workspace.moversVersion=workspace.indicesVersion=workspace.alertsVersion=1;
  workspace.rows.forEach((row,index)=>Object.assign(row,{type:'price',symbol:index?'ETHUSDT':'BTCUSDT',interval:'4h',sync:true}));
  await page.addInitScript(workspace=>{
   localStorage.setItem('zgua-market-workspace-v3',JSON.stringify({version:1,active:workspace.id,items:[workspace]}));
   let library;Object.defineProperty(window,'LightweightCharts',{configurable:true,get:()=>library,set:value=>{
    library={...value,createChart:(element,options)=>{const chart=value.createChart(element,options);chart.__host=element;(window.__charts||=[]).push(chart);return chart;}};
   }});
  },workspace);
  const end=Math.floor(Date.now()/14400000)*14400;
  await page.route('**/api/**',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/api/config'||url.pathname==='/api/market-data/catalog')return route.continue();
   if(url.pathname==='/api/candles'){
    const eth=url.searchParams.get('symbol')==='ETHUSDT',count=eth?100:200,base=eth?2500:80000;
    return route.fulfill({json:{candles:Array.from({length:count},(_,i)=>({time:end-(count-1-i)*14400,open:base+i,close:base+i+1,high:base+i+10,low:base+i-10,volume:100}))}});
   }
   return route.fulfill({json:{user:null,quotes:[],series:[],alerts:[],events:[],coins:[]}});
  });
  await page.goto('http://127.0.0.1:5000/dashboard');
  await page.waitForFunction(()=>window.__charts?.filter(chart=>chart.__host.isConnected).length===2);
  const source=page.locator('.row-chart').first();await source.scrollIntoViewIfNeeded();await source.hover();
  await page.mouse.wheel(0,1);await page.waitForTimeout(150);
  for(const range of [{from:-100000,to:100000},{from:-1000,to:-990},{from:1000,to:1010},{from:150,to:170}]){
   await page.evaluate(range=>window.__charts.filter(chart=>chart.__host.isConnected)[0].timeScale().setVisibleLogicalRange(range),range);
   await page.waitForTimeout(150);
   const state=await page.evaluate(()=>{
    const charts=window.__charts.filter(chart=>chart.__host.isConnected),time=charts[0].timeScale().getVisibleRange().from;
    return charts.map(chart=>({range:chart.timeScale().getVisibleRange(),logical:chart.timeScale().getVisibleLogicalRange(),x:chart.timeScale().timeToCoordinate(time)}));
   });
   assert(Math.abs(state[0].logical.from-state[1].logical.from)<.01,JSON.stringify(state));
   assert(Math.abs(state[0].logical.to-state[1].logical.to)<.01,JSON.stringify(state));
   assert(Math.abs(state[0].x-state[1].x)<=2,JSON.stringify(state));
   for(const chart of state){assert(chart.range.from>=end-99*14400);assert(chart.range.to<=end);}
  }
  await page.screenshot({path:'reports/ui-checks/dashboard-btc-eth-sync-edges.png'});
  assert.deepEqual(errors,[]);console.log('PASS: BTC/ETH 4h charts with unequal histories stay pixel-aligned at both scroll edges and extreme zoom.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
