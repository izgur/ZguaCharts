const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const d3=require('../static/vendor/d3-hierarchy.min.js');
const context={window:{d3},Map,Set,URL,URLSearchParams,Intl};
vm.runInNewContext(fs.readFileSync(require.resolve('../static/market-movers3.js'),'utf8').replace('window.MarketMovers={','window.testLayout=layout;window.MarketMovers={'),context);
for(const [width,height] of [[1400,700],[360,600]]){
 for(const weights of [Array(100).fill(0),Array.from({length:100},(_,i)=>i===0?350:.01+i*.001)]){
  const nodes=context.window.testLayout(weights.map((bubbleWeight,i)=>({rank:i+1,bubbleWeight})),width,height);
  assert.equal(nodes.length,100);
  for(const [i,n] of nodes.entries()){
   assert(n.r>8,'Small moves must remain visible');
   assert(n.x-n.r>=0&&n.y-n.r>=0&&n.x+n.r<=width&&n.y+n.r<=height,'Circle must fit');
   assert(Math.min(...nodes.filter(other=>other!==n).map(other=>Math.hypot(n.x-other.x,n.y-other.y)-n.r-other.r))<3,'Each bubble must stay close to its packed neighbors');
   for(const other of nodes.slice(i+1))assert(Math.hypot(n.x-other.x,n.y-other.y)>=n.r+other.r-.01,'Circles must not overlap');
  }
 }
}
console.log('Bubble packing: zero moves, outliers, desktop/mobile bounds and non-overlap passed.');
