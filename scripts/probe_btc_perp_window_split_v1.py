import datetime,hashlib,json,os,pathlib,urllib.parse,urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'reports/research-campaigns/btc-perp-window-split-v1-20261217'
def h(raw):return hashlib.sha256(raw).hexdigest()
def write(name,value):
 raw=json.dumps(value,separators=(',',':'),allow_nan=False).encode()
 with (OUT/name).open('xb') as f:f.write(raw)
 with (OUT/(name+'.receipt.json')).open('xb') as f:f.write(json.dumps({'sha256':h(raw)}).encode())
def main():
 assert os.environ.get('ZGUA_LOCAL_ONLY')=='1';assert datetime.datetime.now(datetime.timezone.utc)<datetime.datetime(2026,12,30,23,tzinfo=datetime.timezone.utc)
 OUT.mkdir(parents=True,exist_ok=True);assert not (OUT/'plan.json').exists(),'Preserve registered diagnostic; no automatic retry'
 start=1679155200000;mid=start+500*300000;end=start+1000*300000
 jobs=[('trade-half-a','kline',start,mid,'5',500),('trade-half-b','kline',mid,end,'5',500),('mark-first','mark-price-kline',1632355200000,1632355200000+1000*300000,'5',1000),('trade-native4h','kline',1632355200000,1632355200000+1000*14400000,'240',1000)]
 write('plan.json',{'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceHash':h(pathlib.Path(__file__).read_bytes()),'purpose':'Diagnose fixed1000-row API server-error window using disjoint500-row halves, and test required mark/native endpoints. No strategy scoring.','maximumRequests':4,'combinedPriorRequests':190,'combinedCap':900,'automaticRetries':False,'jobs':jobs,'symbol':'BTCUSDT','category':'linear','reservedDataRead':False})
 result=[]
 for name,endpoint,start,end,interval,count in jobs:
  params={'category':'linear','symbol':'BTCUSDT','interval':interval,'start':start,'end':end-1,'limit':1000};url='https://api.bybit.com/v5/market/'+endpoint+'?'+urllib.parse.urlencode(params);r={'name':name,'url':url,'success':False}
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ZguaHistoricalEndpointDiagnostic/1'}),timeout=12) as response:raw=response.read(2097153)
   assert len(raw)<=2097152
   with (OUT/(name+'.json')).open('xb') as f:f.write(raw)
   body=json.loads(raw);r.update(sha256=h(raw),retCode=body.get('retCode'),retMsg=body.get('retMsg'));assert body.get('retCode')==0
   data=body['result'];assert data['symbol']=='BTCUSDT' and data['category']=='linear';times=sorted(int(x[0]) for x in data['list']);step=300000 if interval=='5' else 14400000;assert len(times)==count and all(t==start+i*step for i,t in enumerate(times));r.update(success=True,rows=len(times),first=times[0],last=times[-1])
  except Exception as exc:r['error']=type(exc).__name__+': '+str(exc)
  result.append(r)
 write('results.json',{'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'requests':4,'combinedRequests':194,'results':result,'strategyScoringPerformed':False});print(json.dumps(result))
if __name__=='__main__':main()
