const fs=require('fs'),path=require('path'),crypto=require('crypto');
function appendPublished(dir,row,now=Date.now){
 if(row.type==='minute'&&(row.symbol!=='BTCUSDT'||row.category!=='spot'||row.source!=='bybit'))throw Error('Publication receipts are BTCUSDT spot only');
 const date=new Date(row.minute??now()).toISOString().slice(0,10),line=JSON.stringify(row);
 fs.appendFileSync(path.join(dir,'bybit-spot-'+date+'.jsonl'),line+'\n');
 if(row.type==='minute'){
  // Captured after the aggregate append completes, not its last trade timestamp.
  const receipt={symbol:'BTCUSDT',category:'spot',minute:row.minute,availableAt:now(),recordHash:crypto.createHash('sha256').update(line).digest('hex')};
  fs.appendFileSync(path.join(dir,'availability-'+date+'.jsonl'),JSON.stringify(receipt)+'\n');
 }
}
module.exports={appendPublished};
