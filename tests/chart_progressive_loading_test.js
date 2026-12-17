const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('static/app.js','utf8');
const extract=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
(async()=>{
 const events=[],quotes=new Map(),rows=[{source:'bybit',symbol:'BTCUSDT'},{source:'bybit',symbol:'ETHUSDT'}];
 const context={URLSearchParams,Date,Map,console,initialChartStage:0,uiPrefs:{progressiveLoading:true,watchColumns:['last','signal1h']},
  watchlistContent:{},watchlistSection:{open:true},watchlistRefreshInFlight:false,WATCHLIST_REFRESH_MS:60000,
  watchVisibleRows:()=>rows,watchlistRequestKey:()=> 'fixed',watchlistQuotes:quotes,
  window:{ChartWatchlists:{id:r=>r.source+':'+r.symbol},ChartPresentation:{changes:()=>({change24h:1})}},
  config:{sources:{bybit:{timeframes:['1h']}}},timeframeForWatchSymbol:()=> '1h',visibleChartCount:()=>1,
  updateWatchQuoteRow:r=>events.push('paint:'+r.symbol),chartPaint:async()=>events.push('yield'),scheduleWatchlistRefresh:()=>{},
  apiGet:async url=>{const u=new URL(url,'http://test');events.push(u.pathname+':'+u.searchParams.get('symbol'));return u.pathname==='/api/candles'?{candles:[{time:1800000000,volume:1}]}:{score:60,tone:'positive',signalDirection:'LONG'};}
 };
 vm.createContext(context);vm.runInContext(extract('async function refreshWatchlistData(', '\nfunction sourceForWatchSymbol'),context);
 await context.refreshWatchlistData();
 const firstSignal=events.findIndex(e=>e.startsWith('/api/signals'));
 assert(firstSignal>events.indexOf('/api/candles:ETHUSDT'));
 assert(firstSignal>events.indexOf('paint:ETHUSDT'));
 assert.equal(quotes.get('bybit:BTCUSDT').signals['1h'].score,60);
 const paneSource=extract('async function startPane(', '\nfunction startBinancePolling');
 const order=[];
 const pane={requestId:0,performanceTimings:{},node:{classList:{contains:()=>false}},sourceSelect:{value:'bybit'},symbolSelect:{value:'BTCUSDT'},timeframeSelect:{value:'1h'},presetSelect:{value:'none'},
  status:{},tickerSymbol:{},tickerPrice:{},chart:{timeScale:()=>({applyOptions(){}}),priceScale:()=>({applyOptions(){}})},series:{setData:()=>order.push('main'),applyOptions(){}},disposed:false};
 const main={console,performance:{now:()=>0},clearInterval,uiPrefs:{progressiveLoading:true},initialChartStage:0,initialSidebarLoad:null,watchlistContent:{hidden:true},
  updateSymbolPickerButton(){},refreshHeaderSignalStrip(){},clearIndicatorSeries(){},clearSignalMarkers(){},clearBacktestMarkers(){},historyLimitForPane:()=>300,
  loadCandles:async()=>({candles:[{time:1,close:100}]}),jumpPaneToNow(){},updateTicker(){},
  chartPaint:async()=>{},renderIndicators:async()=>order.push('indicators'),connectBybit:()=>order.push('feed'),config:{sources:{bybit:{live:'websocket'}}},
  refreshWatchlistData:async()=>{order.push('watch-prices');await Promise.resolve();order.push('watch-signals');},
  window:{ChartWatchlists:{load(){}},ChartPerformance:{refresh(){}}},renderSelectedStrategy:async()=>order.push('tactic'),renderSignals:async()=>{},
  candleStatusText:()=> 'Ready',renderDataDiagnostics(){},scheduleWatchlistRefresh(){}};
 vm.createContext(main);vm.runInContext(paneSource,main);await main.startPane(pane);
 assert.deepEqual(order,['main','indicators','tactic','feed']);
 assert(!source.includes('progressiveLoading'),'Experimental loading path is removed, including saved preferences');
 console.log('Loading rollback passed: original concurrent chart initialization restored; watchlist still publishes all prices before signals.');
})().catch(error=>{console.error(error);process.exitCode=1;});
