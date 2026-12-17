import concurrent.futures,datetime,hashlib,json,math,os,pathlib,threading,time,urllib.parse,urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'reports/research-campaigns/btc-historical-context-coverage-v1-20261215'
START=1632355200000;END=1759708800000;STEP=14400000
h=lambda b:hashlib.sha256(b).hexdigest()
def main():
 if os.environ.get('ZGUA_LOCAL_ONLY')!='1':raise RuntimeError('Local-only required')
 if datetime.datetime.now(datetime.timezone.utc)>=datetime.datetime(2026,12,30,23,tzinfo=datetime.timezone.utc):raise RuntimeError('Authorization ended')
 OUT.mkdir(parents=True,exist_ok=True)
 plan={'attribution':'BTCUSDT linear context coverage only; inspected development dates, no strategy returns','symbol':'BTCUSDT','category':'linear','start':START,'endExclusive':END,'oiInterval':'4h','maximumRequests':96,'workers':3,'requestTimeoutSeconds':12,'overallSeconds':240,'responseByteCap':1048576,'pagination':'Disjoint fixed windows of at most200 four-hour intervals; no automatic retry','sourceHash':h(pathlib.Path(__file__).read_bytes()),'reservedOutcomesRead':False,'publicationTiming':'Historical event timestamps do not prove original publication availability','fundingCadence':'8h reference-grid diagnostics only; not a certified historical instrument-interval table'}
 rawplan=json.dumps(plan,sort_keys=True,indent=2).encode();pf=OUT/'plan.json'
 if pf.exists():
  if pf.read_bytes()!=rawplan:raise RuntimeError('Changed registered coverage audit')
  if (OUT/'results.json').exists():
   raw=(OUT/'results.json').read_bytes();assert h(raw)==json.loads((OUT/'results.json.receipt.json').read_text())['sha256'];print('Completed context coverage audit verified/preserved');return
  raise RuntimeError('Interrupted coverage audit; preserve attempts for audit')
 with pf.open('xb') as f:f.write(rawplan)
 (OUT/'plan.json.receipt.json').write_text(json.dumps({'sha256':h(rawplan)}))
 jobs=[]
 for index,start in enumerate(range(START,END,200*STEP)):
  for kind in ['funding','oi']:jobs.append((index,kind,start,min(END,start+200*STEP)))
 assert len(jobs)<=96
 begun=time.monotonic();lock=threading.Lock()
 def run(job):
  index,kind,start,end=job;result={'index':index,'kind':kind,'start':start,'endExclusive':end}
  if time.monotonic()-begun>228:return {**result,'error':'Overall time budget; request not made','requested':False}
  params={'category':'linear','symbol':'BTCUSDT','startTime':start,'endTime':end-1,'limit':200}
  if kind=='oi':params['intervalTime']='4h'
  url='https://api.bybit.com/v5/market/'+('open-interest' if kind=='oi' else 'funding/history')+'?'+urllib.parse.urlencode(params);result.update(url=url,requested=True)
  with lock:
   with (OUT/'attempts.jsonl').open('a') as f:f.write(json.dumps({**result,'at':datetime.datetime.now(datetime.timezone.utc).isoformat()})+'\n')
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ZguaHistoricalCoverageAudit/1'}),timeout=12) as response:raw=response.read(1048577);result['httpStatus']=response.status
   if len(raw)>1048576:raise RuntimeError('Response byte cap')
   name=kind+'-'+str(index).zfill(3)+'.json'
   with (OUT/name).open('xb') as f:f.write(raw)
   result.update(responseFile=name,responseHash=h(raw));body=json.loads(raw);result.update(retCode=body.get('retCode'),retMsg=body.get('retMsg'));data=body.get('result',{}).get('list',[]);rows=[]
   for x in data:
    timestamp=int(x['timestamp' if kind=='oi' else 'fundingRateTimestamp']);value=float(x['openInterest' if kind=='oi' else 'fundingRate'])
    if not(start<=timestamp<end) or not math.isfinite(value) or (kind=='oi' and value<=0):raise RuntimeError('Invalid range/value')
    rows.append({'time':timestamp,'value':value})
   result.update(rows=rows,success=body.get('retCode')==0,cursorPresent=bool(body.get('result',{}).get('nextPageCursor')))
  except Exception as exc:result.update(success=False,error=type(exc).__name__+': '+str(exc))
  return result
 with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:responses=list(executor.map(run,jobs))
 series={};summary={}
 for kind in ['funding','oi']:
  values=[r for response in responses if response['kind']==kind and response.get('success') for r in response['rows']];values.sort(key=lambda r:r['time']);times=[r['time'] for r in values];unique=set(times);step=STEP if kind=='oi' else 2*STEP;expected=set(range(START,END,step));gaps=sorted(expected-unique);extra=sorted(unique-expected);series[kind]=values
  summary[kind]={'rows':len(values),'uniqueTimestamps':len(unique),'duplicates':len(times)-len(unique),'expectedOnReferenceGrid':len(expected),'missingOnReferenceGrid':len(gaps),'unexpectedOnReferenceGrid':len(extra),'first':min(times) if times else None,'last':max(times) if times else None,'maximumObservedGapMs':max((b-a for a,b in zip(times,times[1:])),default=None),'missingTimestampExamples':gaps[:20],'timestampGridComplete':not gaps and not extra and len(times)==len(unique)}
 report={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'planHash':h(rawplan),'requestsAttempted':sum(r.get('requested',False) for r in responses),'failedWindows':[{k:r.get(k) for k in ['kind','index','start','endExclusive','error','retCode']} for r in responses if not r.get('success')],'elapsedSeconds':time.monotonic()-begun,'summary':summary,'pointInTimePublicationCertified':False,'strategyScoringPerformed':False,'historicalDataIsDevelopmentOnly':True,'notes':['Timestamp coverage is separate from semantic accuracy, vendor revision history and point-in-time availability.','Funding8h reference completeness alone does not certify every historical settlement interval.','No gaps are filled and no strategy thresholds are fitted.']}
 for kind,values in series.items():
  raw=json.dumps(values,separators=(',',':')).encode();name=kind+'-normalized.json'
  with (OUT/name).open('xb') as f:f.write(raw)
  (OUT/(name+'.receipt.json')).write_text(json.dumps({'sha256':h(raw)}))
 raw=json.dumps(report,indent=2).encode()
 with (OUT/'results.json').open('xb') as f:f.write(raw)
 (OUT/'results.json.receipt.json').write_text(json.dumps({'sha256':h(raw)}))
 print(json.dumps({'requests':report['requestsAttempted'],'failedWindows':len(report['failedWindows']),'summary':summary,'publicationAvailabilityCertified':False,'strategyReturnsScored':False}))
if __name__=='__main__':main()
