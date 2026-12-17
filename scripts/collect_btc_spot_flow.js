const fs=require('fs'),path=require('path');
const {appendPublished}=require('./spot_flow_publication');
class SpotFlow {
  constructor(write,now=()=>Date.now()){this.write=write;this.now=now;this.bids=new Map();this.asks=new Map();this.rows=new Map();this.ids=new Set();this.connectedAt=now();this.bookReady=false;this.generation=0;this.lastBookAt=0;this.closedThrough=-Infinity;this.lateEvents=0;}
  reset(){this.bids.clear();this.asks.clear();this.ids.clear();this.bookReady=false;this.lastBookAt=0;this.connectedAt=this.now();this.generation++;for(const r of this.rows.values())r.partial=true;}
  row(time){const minute=Math.floor(time/60000)*60000;if(!this.rows.has(minute))this.rows.set(minute,{type:'minute',source:'bybit',category:'spot',symbol:'BTCUSDT',minute,generation:this.generation,partial:this.connectedAt>minute,buyNotional:0,sellNotional:0,trades:0,bookSamples:0,spreadBpsSum:0,imbalanceSum:0});return this.rows.get(minute);}
  trade(t){const time=Number(t.T),price=Number(t.p),size=Number(t.v);if(t.s!=='BTCUSDT'||!Number.isFinite(time)||!(price>0)||!(size>0)||!['Buy','Sell'].includes(t.S))return;
    if(time<this.now()-120000||time>this.now()+10000)return;
    if(Math.floor(time/60000)*60000<=this.closedThrough){this.lateEvents++;return;}
    const id=String(t.i||'');if(!id||this.ids.has(id))return;this.ids.add(id);if(this.ids.size>100000)this.ids.delete(this.ids.values().next().value);
    const r=this.row(time);r[t.S==='Buy'?'buyNotional':'sellNotional']+=price*size;r.trades++;r.lastEventTime=Math.max(r.lastEventTime||0,time);r.lastReceiveTime=this.now();
    if(!r.firstTradeTime||time<r.firstTradeTime){r.firstTradeTime=time;r.open=price;}if(!r.lastTradeTime||time>=r.lastTradeTime){r.lastTradeTime=time;r.close=price;}
  }
  book(p){const d=p.data||{};if(d.s!=='BTCUSDT')return;
    if(p.type==='snapshot'||d.u===1){this.bids.clear();this.asks.clear();this.bookReady=true;}
    if(!this.bookReady)return;
    for(const [entries,map]of [[d.b,this.bids],[d.a,this.asks]])for(const [price,size]of entries||[]){if(Number(size)===0)map.delete(price);else if(Number(price)>0&&Number(size)>0)map.set(price,Number(size));}
    const bids=[...this.bids].map(([p,q])=>[Number(p),q]).sort((a,b)=>b[0]-a[0]),asks=[...this.asks].map(([p,q])=>[Number(p),q]).sort((a,b)=>a[0]-b[0]);
    if(!bids.length||!asks.length||asks[0][0]<=bids[0][0]){this.bookReady=false;return;}
    const event=Number(p.cts||p.ts),now=this.now();if(!Number.isFinite(event)||Math.abs(now-event)>5000)return;
    if(Math.floor(event/60000)*60000<=this.closedThrough){this.lateEvents++;return;}
    // Bound sampling to one observation per second, not exchange message frequency.
    if(now-this.lastBookAt<1000)return;this.lastBookAt=now;
    const r=this.row(event),mid=(asks[0][0]+bids[0][0])/2;
    const depth=xs=>xs.filter(([price])=>Math.abs(price/mid-1)<=.001).reduce((s,[price,q])=>s+price*q,0),buy=depth(bids),sell=depth(asks);
    r.bookSamples++;r.spreadBpsSum+=(asks[0][0]-bids[0][0])/mid*10000;r.imbalanceSum+=(buy-sell)/(buy+sell||1);r.lastBookEventTime=event;r.lastBookReceiveTime=now;
  }
  flush(force=false){for(const [minute,r]of this.rows){if(!force&&minute+60000>this.now()-15000)continue;const {spreadBpsSum,imbalanceSum,...out}=r;out.partial=r.partial||minute+60000>this.now();out.meanSpreadBps=r.bookSamples?spreadBpsSum/r.bookSamples:null;out.meanDepthImbalance=r.bookSamples?imbalanceSum/r.bookSamples:null;out.signedNotional=r.buyNotional-r.sellNotional;this.write(out);this.closedThrough=Math.max(this.closedThrough,minute);this.rows.delete(minute);}}
}
function main(){
  const dir=path.resolve(__dirname,'../reports/market-flow-spot');fs.mkdirSync(dir,{recursive:true});
  const write=x=>appendPublished(dir,x);
  const flow=new SpotFlow(write),deadline=process.argv[2]?Date.parse(process.argv[2]):Date.now()+168*3600000;
  if(!Number.isFinite(deadline)||deadline<=Date.now()||deadline>Date.now()+168*3600000)throw Error('Collector deadline must be within the next seven days');
  let socket,ping,retry,stopping=false,last=0,connected=false,reconnects=0;
  function event(type,extra={}){write({type,at:new Date().toISOString(),symbol:'BTCUSDT',category:'spot',...extra});}
  function connect(){if(stopping)return;flow.reset();socket=new WebSocket('wss://stream.bybit.com/v5/public/spot');
    socket.addEventListener('open',()=>{connected=true;last=Date.now();event('connected');socket.send(JSON.stringify({op:'subscribe',args:['publicTrade.BTCUSDT','orderbook.50.BTCUSDT']}));ping=setInterval(()=>{if(socket.readyState===WebSocket.OPEN)socket.send(JSON.stringify({op:'ping'}));},20000);});
    socket.addEventListener('message',e=>{last=Date.now();try{const p=JSON.parse(String(e.data));if(p.op==='subscribe'){if(!p.success){event('subscriptionFailed',{message:p.ret_msg});socket.close();}else event('subscribed');}
      if(p.topic==='publicTrade.BTCUSDT')for(const t of p.data||[])flow.trade(t);else if(p.topic==='orderbook.50.BTCUSDT')flow.book(p);
    }catch(e){event('parseError',{message:e.message});}});
    socket.addEventListener('error',e=>event('socketError',{message:e.message||'connection failed'}));
    socket.addEventListener('close',()=>{connected=false;clearInterval(ping);flow.reset();event('disconnected');if(!stopping){reconnects++;retry=setTimeout(connect,Math.min(60000,5000+reconnects*1000));}});
  }
  const timer=setInterval(()=>{flow.flush();const status={at:new Date().toISOString(),pid:process.pid,paperOnly:true,symbol:'BTCUSDT',category:'spot',connected,lastMessageAt:last?new Date(last).toISOString():null,bookReady:flow.bookReady,reconnects,lateEventsDropped:flow.lateEvents,endsAt:new Date(deadline).toISOString()};fs.writeFileSync(path.join(dir,'status.json'),JSON.stringify(status));
    if(Date.now()>=deadline)stop();else if(socket&&Date.now()-(last||flow.connectedAt)>60000)socket.close();},10000);
  function stop(){if(stopping)return;stopping=true;clearInterval(timer);clearInterval(ping);clearTimeout(retry);flow.flush(true);event('stopped');fs.writeFileSync(path.join(dir,'status.json'),JSON.stringify({at:new Date().toISOString(),phase:'stopped',paperOnly:true}));if(socket)socket.close();}
  process.on('SIGINT',stop);process.on('SIGTERM',stop);connect();
}
if(require.main===module)main();
module.exports={SpotFlow};
