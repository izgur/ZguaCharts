import concurrent.futures,datetime,hashlib,json,math,os,pathlib,threading,time,urllib.parse,urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1]
OUT=ROOT/'reports/research-campaigns/btc-perp-history-v2-20261217'
FUND=ROOT/'reports/research-campaigns/btc-historical-context-coverage-v1-20261215'
START=1632355200000;FROM=1640995200000;END=1759708800000;STEP=300000
AUTH_END=datetime.datetime(2026,12,30,23,tzinfo=datetime.timezone.utc)
def sha(raw):return hashlib.sha256(raw).hexdigest()
def rawjson(x):return json.dumps(x,separators=(',',':'),allow_nan=False).encode()
def write(name,value):
 raw=rawjson(value)
 with (OUT/name).open('xb') as f:f.write(raw)
 with (OUT/(name+'.receipt.json')).open('xb') as f:f.write(rawjson({'sha256':sha(raw)}))
 return sha(raw)
def verified(directory,name):
 raw=(directory/name).read_bytes();assert sha(raw)==json.loads((directory/(name+'.receipt.json')).read_text())['sha256'];return json.loads(raw)
def aggregate(rows):
 out=[]
 for i in range(0,len(rows),48):
  a=rows[i:i+48];assert len(a)==48
  out.append({'time':a[0]['time'],'open':a[0]['open'],'high':max(b['high'] for b in a),'low':min(b['low'] for b in a),'close':a[-1]['close'],'volume':sum(b['volume'] for b in a),'turnover':sum(b['turnover'] for b in a)})
 return out
def main():
 assert os.environ.get('ZGUA_LOCAL_ONLY')=='1','Local-only required'
 assert datetime.datetime.now(datetime.timezone.utc)<AUTH_END,'Collection authorization ended'
 OUT.mkdir(parents=True,exist_ok=True)
 source=sha(pathlib.Path(__file__).read_bytes())
 old=ROOT/'reports/research-campaigns/btc-perp-history-v1-20261217';oldplan=verified(old,'plan.json');oldresult=verified(old,'results.json')
 assert sha((ROOT/'scripts/audit_btc_perp_history_v1.py').read_bytes())==oldplan['sourceHash']
 for name,h in oldresult['files'].items():assert sha((old/name).read_bytes())==h
 oldrequests=oldresult['requestsAttempted'];assert oldrequests==30 and oldresult['dataAdmitted']==False
 
 if (OUT/'plan.json').exists():
  plan=verified(OUT,'plan.json');assert plan['sourceHash']==source
  if not (OUT/'completion.json').exists():raise RuntimeError('Interrupted historical data audit; preserve attempts, no automatic retry')
  done=verified(OUT,'completion.json')
  for name,h in done['files'].items():assert sha((OUT/name).read_bytes())==h
  report=verified(OUT,'results.json');assert report['dataAdmitted'];print(json.dumps({'phase':'verified-preserved','requests':report['requestsAttempted']}));return
 funding=verified(FUND,'funding-normalized.json');provenance=verified(FUND,'provenance.json');assert sha((FUND/'funding-normalized.json').read_bytes())==provenance['normalized']['funding'];assert all(START<=r['time']<END for r in funding)
 plan={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceHash':source,'symbol':'BTCUSDT','category':'linear','purpose':'historical data admission only; no strategy returns','from':FROM//1000,'warmupFrom':START//1000,'toExclusive':END//1000,'series':['trade5m','mark5m','native4h'],'maximumRequests':900,'workers':3,'requestsPerSecondMaximum':3,'requestTimeoutSeconds':12,'overallSeconds':600,'responseByteCap':2097152,'automaticRetries':'At most3 attempts ONLY for API10000/10006/10016 or HTTP429/500/502/503/504; backoff2s/5s; all failures preserved; never retry invalid/missing bars or scope errors','maximumCombinedV1V2Requests':900,'parentPlanHash':sha((old/'plan.json').read_bytes()),'parentResultHash':sha((old/'results.json').read_bytes()),'parentRequests':oldrequests,'fundingHash':sha((FUND/'funding-normalized.json').read_bytes()),'fundingPublicationCertified':False,'reservedDataRead':False,'ordersOrLeverageEnabled':False,'strategyScoringPerformed':False,'allowedHost':'api.bybit.com','allowedPaths':['/v5/market/kline','/v5/market/mark-price-kline'],'references':['https://bybit-exchange.github.io/docs/v5/market/kline','https://bybit-exchange.github.io/docs/v5/market/mark-kline','https://www.bybit.com/en/help-center/article/Funding-fee-calculation']}
 ph=write('plan.json',plan);write('started.json',{'at':plan['at'],'planHash':ph})
 jobs=[]
 for kind,step in [('trade5m',STEP),('mark5m',STEP),('native4h',48*STEP)]:
  for i,start in enumerate(range(START,END,1000*step)):jobs.append((kind,i,start,min(END,start+1000*step),step))
 assert len(jobs)<=900
 begun=time.monotonic();lock=threading.Lock();next_request=[begun];attempts=[0];stop=threading.Event();reused={}
 for name,h in oldresult['files'].items():
  raw=(old/name).read_bytes();body=json.loads(raw)
  if body.get('retCode')==0:
   assert name.startswith('trade5m-')
   with (OUT/name).open('xb') as f:f.write(raw)
   reused[name]={'sha256':h,'from':'btc-perp-history-v1-20261217'}
 write('reused-responses.json',reused)
 
 def parse(raw,kind,start,end,step):
  body=json.loads(raw);assert body.get('retCode')==0,'API error '+str(body.get('retCode'))+': '+str(body.get('retMsg'));result=body['result'];assert result['symbol']=='BTCUSDT' and result['category']=='linear','Wrong market scope';rows=[]
  for r in result['list']:
   t=int(r[0]);values=list(map(float,r[1:5]));assert start<=t<end and t%step==0 and all(math.isfinite(v) and v>0 for v in values),'Invalid price/time'
   o,h,l,c=values;assert l<=min(o,c)<=max(o,c)<=h,'Invalid OHLC'
   v=float(r[5]) if kind!='mark5m' else 0;turn=float(r[6]) if kind!='mark5m' else 0;assert math.isfinite(v) and v>=0 and math.isfinite(turn) and turn>=0
   rows.append({'time':t//1000,'open':o,'high':h,'low':l,'close':c,'volume':v,'turnover':turn})
  rows.sort(key=lambda r:r['time']);assert len(rows)==(end-start)//step,'Missing candle count';assert all(r['time']==(start+i*step)//1000 for i,r in enumerate(rows)),'Gap/duplicate/out-of-order candle';return rows
 def run(job):
  kind,index,start,end,step=job;meta={'kind':kind,'index':index,'start':start,'endExclusive':end,'step':step,'success':False,'attemptFiles':{}}
  name=kind+'-'+str(index).zfill(3)+'.json'
  if name in reused:
   raw=(OUT/name).read_bytes();rows=parse(raw,kind,start,end,step);return {**meta,'requested':False,'reused':True,'success':True,'file':name,'sha256':sha(raw),'rows':rows}
  params={'category':'linear','symbol':'BTCUSDT','interval':'240' if kind=='native4h' else '5','start':start,'end':end-1,'limit':1000};endpoint='/v5/market/mark-price-kline' if kind=='mark5m' else '/v5/market/kline';url='https://api.bybit.com'+endpoint+'?'+urllib.parse.urlencode(params)
  for number in range(1,4):
   if stop.is_set() or time.monotonic()-begun>588 or datetime.datetime.now(datetime.timezone.utc)>=AUTH_END:return {**meta,'requested':meta.get('requested',False),'error':'Bounded audit stopped before request'}
   with lock:
    if attempts[0]+oldrequests>=900:return {**meta,'error':'Combined900 request cap reached'}
    slot=max(time.monotonic(),next_request[0]);next_request[0]=slot+1/3;attempts[0]+=1
    with (OUT/'attempts.jsonl').open('a') as f:f.write(json.dumps({**{k:v for k,v in meta.items() if k!='attemptFiles'},'requested':True,'attempt':number,'url':url})+'\n')
   wait=slot-time.monotonic()
   if wait>0:time.sleep(wait)
   meta['requested']=True;retry=False
   try:
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ZguaBoundedBTCPerpHistory/2'}),timeout=12) as response:
     assert urllib.parse.urlparse(response.geturl()).hostname=='api.bybit.com';raw=response.read(2097153);meta['httpStatus']=response.status
    assert len(raw)<=2097152,'Response byte cap';body=json.loads(raw)
    if body.get('retCode') in [10000,10006,10016]:
     ename=name+'.attempt-'+str(number)+'.error.json'
     with (OUT/ename).open('xb') as f:f.write(raw)
     meta['attemptFiles'][ename]=sha(raw);retry=True;raise RuntimeError('Transient API '+str(body.get('retCode'))+': '+str(body.get('retMsg')))
    rows=parse(raw,kind,start,end,step)
    with (OUT/name).open('xb') as f:f.write(raw)
    meta.update(file=name,sha256=sha(raw),success=True,rows=rows);return meta
   except Exception as exc:
    if isinstance(exc,urllib.error.HTTPError) and exc.code in [429,500,502,503,504]:retry=True
    meta['error']=type(exc).__name__+': '+str(exc)
    if retry and number<3 and time.monotonic()-begun<580:
     time.sleep(2 if number==1 else 5);continue
    stop.set();return meta
  return meta
 responses=[]
 with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
  for result in executor.map(run,jobs):
   responses.append(result)
   if len(responses)%50==0:print(json.dumps({'phase':'collecting','completedWindows':len(responses),'totalWindows':len(jobs),'requestsAttempted':attempts[0],'elapsedSeconds':round(time.monotonic()-begun,1)}),flush=True)
 failed=[{k:r.get(k) for k in ['kind','index','start','endExclusive','requested','error']} for r in responses if not r['success']]
 report={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'planHash':ph,'requestsAttempted':attempts[0],'combinedV1V2Requests':attempts[0]+oldrequests,'reusedWindows':len(reused),'failedWindows':failed,'elapsedSeconds':time.monotonic()-begun,'dataAdmitted':False,'strategyScoringPerformed':False,'independentValidation':False,'reservedDataRead':False,'originalPublicationOrRevisionHistoryCertified':False}
 inventory={r['file']:r['sha256'] for r in responses if 'file' in r};inventory['reused-responses.json']=sha((OUT/'reused-responses.json').read_bytes());
 for r in responses:inventory.update(r.get('attemptFiles',{}))
 summaries={};series={}
 if not failed:
  for kind in ['trade5m','mark5m','native4h']:
   rows=sorted([row for r in responses if r['kind']==kind for row in r['rows']],key=lambda r:r['time']);step=14400 if kind=='native4h' else 300;assert len(rows)==(END-START)//(step*1000);assert all(row['time']==START//1000+i*step for i,row in enumerate(rows));series[kind]=rows;summaries[kind]={'rows':len(rows),'first':rows[0]['time'],'last':rows[-1]['time'],'missing':0,'duplicates':0}
  signals=aggregate(series['trade5m']);disagreements=[]
  for a,b in zip(signals,series['native4h']):
   for key in ['time','open','high','low','close','volume','turnover']:
    if abs(a[key]-b[key])>max(1e-8,abs(b[key])*1e-7):disagreements.append({'time':a['time'],'field':key,'aggregate':a[key],'native':b[key]})
  report.update(summary=summaries,venueDisagreements=disagreements[:50],venueDisagreementCount=len(disagreements),fundingEvents=len(funding))
  if not disagreements:
   payload={'from':FROM//1000,'to':END//1000,'paperOnly':True,'provenance':{'symbol':'BTCUSDT','source':'bybit_linear','category':'linear','market':'USDT perpetual','warmupFrom':START//1000,'planHash':ph,'fundingHash':plan['fundingHash'],'publicationCertified':False},'signals':signals,'execution':series['trade5m'],'marks':series['mark5m'],'funding':funding}
   inventory['input.json']=write('input.json',payload);report['dataAdmitted']=True
 report['files']=inventory;rh=write('results.json',report)
 if report['dataAdmitted']:write('completion.json',{'sourceHash':source,'planHash':ph,'files':{**inventory,'results.json':rh}})
 print(json.dumps({k:report.get(k) for k in ['dataAdmitted','requestsAttempted','combinedV1V2Requests','reusedWindows','elapsedSeconds','summary','venueDisagreementCount','fundingEvents']},separators=(',',':')),flush=True)
 if not report['dataAdmitted']:raise SystemExit('Data admission failed; preserve every response and attempt; do not score or silently retry')
if __name__=='__main__':main()
