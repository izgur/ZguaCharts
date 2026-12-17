import re,datetime,hashlib,json,math,os,pathlib,sys,time,urllib.error,urllib.parse,urllib.request,uuid
ROOT=pathlib.Path(__file__).resolve().parents[1];BASE=ROOT/'reports/research-campaigns';OUT=BASE/'btc-perp-history-v4';FUND=BASE/'btc-historical-context-coverage-v1-20261215'
START=1632355200000;FROM=1640995200000;END=1759708800000;STEP=300000;AUTH_END=1798671600
# Authorization instant is checked from explicit UTC calendar, never a guessed host timezone.
AUTH_END=datetime.datetime(2026,12,30,23,tzinfo=datetime.timezone.utc).timestamp()
def now():return datetime.datetime.now(datetime.timezone.utc).timestamp()
def h(raw):return hashlib.sha256(raw).hexdigest()
def rawjson(x):return json.dumps(x,separators=(',',':'),allow_nan=False).encode()
def write(name,value):
 raw=rawjson(value)
 with (OUT/name).open('xb') as f:f.write(raw)
 with (OUT/(name+'.receipt.json')).open('xb') as f:f.write(rawjson({'sha256':h(raw)}))
 return h(raw)
def verified(directory,name):
 raw=(directory/name).read_bytes();assert h(raw)==json.loads((directory/(name+'.receipt.json')).read_text())['sha256'];return json.loads(raw)
def jobs():
 out=[]
 for kind,step in [('trade5m',STEP),('mark5m',STEP),('native4h',48*STEP)]:
  for i,start in enumerate(range(START,END,1000*step)):out.append({'kind':kind,'index':i,'start':start,'endExclusive':min(END,start+1000*step),'step':step,'key':kind+'-'+str(i).zfill(3)})
 return out
def parse(raw,j):
 body=json.loads(raw);assert body.get('retCode')==0,'API '+str(body.get('retCode'))+': '+str(body.get('retMsg'));r=body['result'];assert r['symbol']=='BTCUSDT' and r['category']=='linear';out=[]
 for x in r['list']:
  t=int(x[0]);o,hi,lo,c=map(float,x[1:5]);v=float(x[5]) if j['kind']!='mark5m' else 0;turn=float(x[6]) if j['kind']!='mark5m' else 0
  assert j['start']<=t<j['endExclusive'] and t%j['step']==0;assert all(math.isfinite(z) and z>0 for z in [o,hi,lo,c]);assert lo<=min(o,c)<=max(o,c)<=hi;assert math.isfinite(v) and v>=0 and math.isfinite(turn) and turn>=0
  out.append({'time':t//1000,'open':o,'high':hi,'low':lo,'close':c,'volume':v,'turnover':turn})
 out.sort(key=lambda x:x['time']);assert len(out)==(j['endExclusive']-j['start'])//j['step'],'Missing window bars';assert all(x['time']==(j['start']+i*j['step'])//1000 for i,x in enumerate(out)),'Gap or duplicate';return out
def guard():
 assert os.environ.get('ZGUA_LOCAL_ONLY')=='1';p=verified(OUT,'plan.json');assert p['sourceHash']==h(pathlib.Path(__file__).read_bytes())
 for name,sha in p['parentFiles'].items():assert h((ROOT/name).read_bytes())==sha,'Parent provenance changed'
 for f in OUT.glob('attempt-*.json'):
  if not re.fullmatch(r'attempt-\d{6}\.json',f.name):continue
  assert (OUT/(f.stem+'-result.json')).exists(),'Orphan historical data attempt requires audit: '+f.name
 return p
def completed():
 return {j['key']:verified(OUT,'window-'+j['key']+'.json') for j in jobs() if (OUT/('window-'+j['key']+'.json')).exists()}
def attempts():return [verified(OUT,f.name) for f in sorted(OUT.glob('attempt-*.json')) if re.fullmatch(r'attempt-\d{6}\.json',f.name)]
def current(p):
 a=attempts();done=completed();results=[verified(OUT,'attempt-'+str(i+1).zfill(6)+'-result.json') for i in range(len(a))];attention=[r for r in results if r.get('attentionRequired')]
 phase='attention-required' if attention else 'complete' if (OUT/'completion.json').exists() else 'pending'
 cooldown=max([p['initialCooldownUntil']]+[r.get('nextAllowedAt',0) for r in results]);return {'at':now(),'phase':phase,'completeWindows':len(done),'totalWindows':len(jobs()),'remainingWindows':len(jobs())-len(done),'httpAttempts':len(a)+p['parentRequests'],'combinedRequestCap':900,'nextAllowedAt':cooldown,'attention':attention}
def prepare():
 if (OUT/'plan.json').exists():guard();print(json.dumps(current(verified(OUT,'plan.json'))));return
 parents={};cached={};bykey={j['key']:j for j in jobs()}
 for version in [1,2]:
  d=BASE/('btc-perp-history-v'+str(version)+'-20261217');plan=verified(d,'plan.json');result=verified(d,'results.json')
  for f in ['plan.json','results.json']:
   for name in [f,f+'.receipt.json']:parents[str((d/name).relative_to(ROOT))]=h((d/name).read_bytes())
  source=ROOT/('scripts/audit_btc_perp_history_v'+str(version)+'.py');assert h(source.read_bytes())==plan['sourceHash'];parents[str(source.relative_to(ROOT))]=plan['sourceHash']
  for file,sha in result['files'].items():
   raw=(d/file).read_bytes();assert h(raw)==sha;parents[str((d/file).relative_to(ROOT))]=sha
   key=file[:-5] if file.endswith('.json') else ''
   if key in bykey and json.loads(raw).get('retCode')==0:cached[key]=(str((d/file).relative_to(ROOT)),sha,parse(raw,bykey[key]))
 probe=BASE/'btc-perp-window-split-v1-20261217';r=verified(probe,'results.json');assert r['combinedRequests']==194
 for name in ['plan.json','results.json']:
  for f in [name,name+'.receipt.json']:parents[str((probe/f).relative_to(ROOT))]=h((probe/f).read_bytes())
 for r in r['results']:
  if r['name']=='mark-first' and r['success']:
   raw=(probe/'mark-first.json').read_bytes();assert h(raw)==r['sha256'];parents[str((probe/'mark-first.json').relative_to(ROOT))]=r['sha256'];cached['mark5m-000']=(str((probe/'mark-first.json').relative_to(ROOT)),r['sha256'],parse(raw,bykey['mark5m-000']))
 old3=BASE/'btc-perp-history-v3';old3plan=verified(old3,'plan.json');assert not list(old3.glob('attempt-*.json')),'V3 had HTTP attempts; audit budget before replacement'
 assert h((ROOT/'scripts/btc_perp_history_v3.py').read_bytes())==old3plan['sourceHash']
 for name in ['plan.json','plan.json.receipt.json']:parents[str((old3/name).relative_to(ROOT))]=h((old3/name).read_bytes())
 parents['scripts/btc_perp_history_v3.py']=old3plan['sourceHash']
 funding=verified(FUND,'funding-normalized.json');assert all(START<=x['time']<END for x in funding)
 for name in ['funding-normalized.json','funding-normalized.json.receipt.json']:parents[str((FUND/name).relative_to(ROOT))]=h((FUND/name).read_bytes())
 p={'at':now(),'sourceHash':h(pathlib.Path(__file__).read_bytes()),'symbol':'BTCUSDT','category':'linear','from':FROM//1000,'warmupFrom':START//1000,'toExclusive':END//1000,'parentFiles':parents,'parentRequests':194,'combinedRequestCap':900,'initialCooldownUntil':old3plan['initialCooldownUntil'],'maximumRequestsPerInvocation':100,'requestsPerSecondMaximum':1,'maximumInvocationSeconds':180,'perRequestSeconds':12,'maxAttemptsPerWindow':3,'transientCodes':[10000,10006,10016],'transientHTTP':[429,500,502,503,504],'retry':'No immediate retries: defer same pending window at least1h after transient error. Invalid coverage/scope or third failed attempt requires audit. Never reset old attempts.','datasetReturnScoring':False,'publicationCertified':False,'reservedDataRead':False,'ordersOrLeverageEnabled':False}
 write('plan.json',p)
 for key,(source,sha,rows) in cached.items():write('window-'+key+'.json',{'job':bykey[key],'rows':rows,'rawFile':source,'rawHash':sha,'reused':True})
 print(json.dumps(current(p)))
def aggregate(rows):
 out=[]
 for i in range(0,len(rows),48):
  a=rows[i:i+48];assert len(a)==48;out.append({'time':a[0]['time'],'open':a[0]['open'],'high':max(b['high'] for b in a),'low':min(b['low'] for b in a),'close':a[-1]['close'],'volume':sum(b['volume'] for b in a),'turnover':sum(b['turnover'] for b in a)})
 return out
def finalize(p):
 done=completed();assert len(done)==len(jobs());series={};disagreements=[]
 for kind,step in [('trade5m',300),('mark5m',300),('native4h',14400)]:
  rows=sorted([row for value in done.values() if value['job']['kind']==kind for row in value['rows']],key=lambda x:x['time']);assert len(rows)==(END-START)//(step*1000);assert all(r['time']==START//1000+i*step for i,r in enumerate(rows));series[kind]=rows
 signals=aggregate(series['trade5m'])
 for a,b in zip(signals,series['native4h']):
  for k in ['time','open','high','low','close','volume','turnover']:
   if abs(a[k]-b[k])>max(1e-8,abs(b[k])*1e-7):disagreements.append({'time':a['time'],'field':k,'aggregate':a[k],'native':b[k]})
 if disagreements:
  write('admission-error.json',{'at':now(),'reason':'Native4h versus5m disagreement','count':len(disagreements),'examples':disagreements[:50]});raise RuntimeError('Data disagreement; preserve and audit')
 payload={'from':FROM//1000,'to':END//1000,'paperOnly':True,'provenance':{'symbol':'BTCUSDT','category':'linear','source':'bybit_linear','market':'USDT perpetual','warmupFrom':START//1000,'publicationCertified':False},'signals':signals,'execution':series['trade5m'],'marks':series['mark5m'],'funding':verified(FUND,'funding-normalized.json')}
 ih=write('input.json',payload);inventory={}
 for f in OUT.glob('window-*.json'):
  w=verified(OUT,f.name);assert h((ROOT/w['rawFile']).read_bytes())==w['rawHash'];inventory[f.name]=h(f.read_bytes())
 r={'at':now(),'planHash':h((OUT/'plan.json').read_bytes()),'dataAdmitted':True,'strategyScoringPerformed':False,'reservedDataRead':False,'httpAttempts':p['parentRequests']+len(attempts()),'trade5mBars':len(series['trade5m']),'mark5mBars':len(series['mark5m']),'signal4hBars':len(signals),'fundingEvents':len(payload['funding']),'venueDisagreements':0,'inputHash':ih,'windowHashes':inventory};rh=write('results.json',r);write('completion.json',{'inputHash':ih,'resultHash':rh,'planHash':r['planHash']});print(json.dumps(r if False else {k:v for k,v in r.items() if k!='windowHashes'}))
def step():
 p=guard();s=current(p)
 if (OUT/'completion.json').exists():
  d=verified(OUT,'completion.json');assert h((OUT/'input.json').read_bytes())==d['inputHash'];assert h((OUT/'results.json').read_bytes())==d['resultHash'];print(json.dumps(s));return
 if s['phase']=='attention-required' or (OUT/'admission-error.json').exists():raise RuntimeError('Data audit requires attention; no reset/retry')
 if now()>=AUTH_END or s['httpAttempts']>=900:raise RuntimeError('Authorized deadline or combined HTTP cap reached; audit pending data')
 if now()<s['nextAllowedAt']:print(json.dumps({**s,'phase':'cooldown'}));return
 done=completed()
 if len(done)==len(jobs()):finalize(p);return
 began=time.monotonic();last=0;n=0
 for j in jobs():
  if j['key'] in done:continue
  if n>=100 or time.monotonic()-began>168 or now()>=AUTH_END:break
  old=attempts()
  if len(old)+194>=900:break
  prior=sum(a['job']['key']==j['key'] for a in old);assert prior<3,'Window retries exhausted'
  delay=last+1-time.monotonic()
  if delay>0:time.sleep(delay)
  last=time.monotonic();index=len(old)+1;name='attempt-'+str(index).zfill(6);endpoint='mark-price-kline' if j['kind']=='mark5m' else 'kline';params={'category':'linear','symbol':'BTCUSDT','interval':'240' if j['kind']=='native4h' else '5','start':j['start'],'end':j['endExclusive']-1,'limit':1000};url='https://api.bybit.com/v5/market/'+endpoint+'?'+urllib.parse.urlencode(params);write(name+'.json',{'at':now(),'job':j,'url':url,'ordinalForWindow':prior+1});n+=1;out={'at':now(),'success':False,'attentionRequired':False,'nextAllowedAt':0}
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ZguaResumableHistoricalAdmission/4'}),timeout=12) as response:
    assert urllib.parse.urlparse(response.geturl()).hostname=='api.bybit.com';raw=response.read(2097153)
   assert len(raw)<=2097152;fname='raw-'+name+'-response.json'
   with (OUT/fname).open('xb') as f:f.write(raw)
   out.update(rawFile=str((OUT/fname).relative_to(ROOT)),rawHash=h(raw));body=json.loads(raw)
   if body.get('retCode') in p['transientCodes']:
    out.update(error='Transient API '+str(body.get('retCode'))+': '+str(body.get('retMsg')),nextAllowedAt=now()+3600,attentionRequired=prior>=2)
   else:
    rows=parse(raw,j);write('window-'+j['key']+'.json',{'job':j,'rows':rows,'rawFile':out['rawFile'],'rawHash':out['rawHash'],'reused':False});out['success']=True
  except Exception as exc:
   transient=isinstance(exc,urllib.error.HTTPError) and exc.code in p['transientHTTP'];out.update(error=type(exc).__name__+': '+str(exc),nextAllowedAt=now()+3600 if transient else 0,attentionRequired=not transient or prior>=2)
  write(name+'-result.json',out)
  if not out['success']:break
  if n%25==0:print(json.dumps({'phase':'collecting','newSuccessfulWindows':n,'elapsedSeconds':round(time.monotonic()-began,1)}),flush=True)
 s=current(p)
 if s['completeWindows']==s['totalWindows']:finalize(p)
 else:print(json.dumps(s))
def main():
 assert os.environ.get('ZGUA_LOCAL_ONLY')=='1';assert len(sys.argv)==2 and sys.argv[1] in ['prepare','step','status'];OUT.mkdir(parents=True,exist_ok=True);lock=OUT/'worker.lock';token=str(uuid.uuid4())
 with lock.open('x') as f:f.write(json.dumps({'pid':os.getpid(),'token':token,'at':now()}))
 try:
  if sys.argv[1]=='prepare':prepare()
  elif sys.argv[1]=='step':step()
  else:print(json.dumps(current(guard())))
 finally:
  assert json.loads(lock.read_text())['token']==token;lock.unlink()
if __name__=='__main__':main()
