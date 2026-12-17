const NETWORK_CODES=new Set(['ENOTFOUND','EAI_AGAIN','ETIMEDOUT','ECONNRESET','ECONNREFUSED','EHOSTUNREACH','ENETUNREACH','EPIPE','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET']);
const FATAL_CODES=new Set(['EACCES','EPERM','ENOENT','EIO','EEXIST','ENOSPC']);
function isTransient(error){
 const seen=new Set(),queue=[error];
 while(queue.length&&seen.size<16){const e=queue.shift();if(!e||typeof e!=='object'||seen.has(e))continue;seen.add(e);
  if(e instanceof SyntaxError||FATAL_CODES.has(e.code))return false;
  if(NETWORK_CODES.has(e.code))return true;
  if(e.bybitCode===10006)return true;
  const status=Number(e.status??e.statusCode??e.response?.status);if([408,429,500,502,503,504].includes(status))return true;
  if(e.cause)queue.push(e.cause);if(Array.isArray(e.errors))queue.push(...e.errors.slice(0,16));
 }return false;
}
async function retryNetwork(task,{delays=[5000,15000,45000],sleep=ms=>new Promise(r=>setTimeout(r,ms)),onRetry=()=>{}}={}){
 if(!Array.isArray(delays)||delays.length>5||delays.some(d=>!Number.isFinite(d)||d<0||d>60000))throw Error('Invalid bounded retry schedule');
 for(let attempt=0;;attempt++){
  try{return {...await task(),networkRetries:attempt};}
  catch(error){if(!isTransient(error)||attempt>=delays.length){if(error&&typeof error==='object')error.paperRetryAttempts=attempt+1;throw error;}
   onRetry({attempt:attempt+1,delayMs:delays[attempt],code:error.code||error.cause?.code||null,message:error.message});await sleep(delays[attempt]);
  }
 }
}
function watchDecision(rows,previousFailures=0){const failed=rows.filter(r=>!r.ok),fatal=failed.some(r=>!r.retryable),consecutiveFailures=failed.length?previousFailures+1:0;
 return {continueWatching:!fatal,consecutiveFailures,attentionRequired:fatal||consecutiveFailures>=3,phase:fatal?'failed':failed.length?'degraded':'healthy'};
}
module.exports={isTransient,retryNetwork,watchDecision};
