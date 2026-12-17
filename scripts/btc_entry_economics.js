const fs=require('fs'),path=require('path'),crypto=require('crypto');
const BASE=path.resolve(__dirname,'../reports/research-campaigns');
function audit(trades){
 const out={trades:trades.length,gross:0,fees:0,slippage:0,net:0,grossWinners:0,netWinners:0,costFlippedWinners:0,negativeGrossTrades:0,byExit:{},byRegime:{}};
 for(const t of trades){
  if(![t.grossPnl,t.netPnl,t.feePaid,t.slippagePaid].every(Number.isFinite))throw Error('Invalid economics');
  if(Math.abs(t.grossPnl-t.feePaid-t.slippagePaid-t.netPnl)>.002)throw Error('Trade costs do not reconcile');
  out.gross+=t.grossPnl;out.fees+=t.feePaid;out.slippage+=t.slippagePaid;out.net+=t.netPnl;
  out.grossWinners+=Number(t.grossPnl>0);out.netWinners+=Number(t.netPnl>0);
  out.costFlippedWinners+=Number(t.grossPnl>0&&t.netPnl<=0);out.negativeGrossTrades+=Number(t.grossPnl<0);
  for(const [groups,key]of [[out.byExit,t.exitReason||'unknown'],[out.byRegime,t.entryFeatures?.regime||'unknown']]){
   const g=groups[key]||(groups[key]={trades:0,gross:0,net:0,costs:0});g.trades++;g.gross+=t.grossPnl;g.net+=t.netPnl;g.costs+=t.feePaid+t.slippagePaid;
  }
 }
 out.meanGross=trades.length?out.gross/trades.length:null;out.meanCost=trades.length?(out.fees+out.slippage)/trades.length:null;
 out.diagnosis=out.gross<=0?'entry_exit_edge_negative_before_costs':out.net<=0?'positive_gross_edge_erased_by_costs':'positive_net_on_reused_development_only';
 return out;
}
function main(){
 const source=path.join(BASE,'btc15m-entry-location-v3'),report=JSON.parse(fs.readFileSync(path.join(source,'development-report.json'))),rows=[];
 for(const cell of report.summary){
  const file=path.join(source,`${cell.id}-${cell.block}-${cell.stress}.json`),raw=fs.readFileSync(file);
  rows.push({id:cell.id,block:cell.block,stress:cell.stress,sourceHash:crypto.createHash('sha256').update(raw).digest('hex'),...audit(JSON.parse(raw).tradeList)});
 }
 const target=path.join(BASE,'btc-entry-economics-20261030.json');
 const output={at:new Date().toISOString(),symbol:'BTCUSDT',paperOnly:true,rows,note:'Descriptive attribution of frozen executed trades, not a new backtest or fee discount. No hypothetical intrabar exit, reserved period, or subgroup promotion.'};
 if(fs.existsSync(target))throw Error('Economics receipt already exists; preserve it');
 fs.writeFileSync(target,JSON.stringify(output,null,2),{flag:'wx'});console.log(JSON.stringify({output:target,base:rows.filter(r=>r.stress==='base')}));
}
if(require.main===module)main();module.exports={audit};
