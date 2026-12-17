const assert=require('assert');
const {explorerUrl}=require('../static/market-workspace3');
for(const id of ['price','oi','funding','longshort','spotperp','basis','stablecoins','iv','sentiment','btcd','ethd','btcethd','usdtd','totalcap','exbtccap','exbtcethcap']){
 const url=new URL(explorerUrl({type:'panels',metrics:[id],symbol:'ETHUSDT',interval:'1d',days:1825}),'http://localhost');
 assert.equal(url.pathname,'/community/market-data');const p=new URLSearchParams(url.hash.slice(1));assert.equal(p.get('metrics'),id);assert.equal(p.get('symbol'),'ETHUSDT');assert.equal(p.get('days'),'1825');assert.equal(p.get('interval'),'1d');assert.equal(p.get('view'),'panels');
}
const overlay=new URL(explorerUrl({type:'overlay',metrics:['btcd','ethd'],symbol:'BTCUSDT',interval:'4h',days:0}),'http://localhost');assert.equal(new URLSearchParams(overlay.hash.slice(1)).get('metrics'),'btcd,ethd');
console.log('PASS: all available metric links preserve dataset identity, asset, interval, period and comparison mode');
