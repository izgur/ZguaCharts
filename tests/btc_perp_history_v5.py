import contextlib,hashlib,importlib.util,io,json,pathlib,shutil,tempfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('history',ROOT/'scripts/btc_perp_history_v5.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def lifecycle():
 parent=ROOT/'reports/test-tmp';parent.mkdir(parents=True,exist_ok=True);target=pathlib.Path(tempfile.mkdtemp(prefix='perp-history-fixture-',dir=str(parent)));m.OUT=target
 try:
  m.os.environ['ZGUA_LOCAL_ONLY']='1';m.write('plan.json',{'sourceHash':m.h((ROOT/'scripts/btc_perp_history_v5.py').read_bytes()),'parentFiles':{},'initialCooldownUntil':m.now()+3600,'parentRequests':194})
  m.write('attempt-000001.json',{'at':m.now(),'job':{'key':'trade5m-000'}});(target/'raw-attempt-000001-response.json').write_text('{}');m.write('attempt-000001-result.json',{'success':True,'attentionRequired':False,'nextAllowedAt':0})
  assert len(m.attempts())==1;m.guard();assert m.current(m.verified(target,'plan.json'))['httpAttempts']==195
  def forbidden(*args,**kwargs):raise AssertionError('Network must never run in fixtures')
  m.urllib.request.urlopen=forbidden
  with contextlib.redirect_stdout(io.StringIO()):m.step()
  (target/'attempt-000001-result.json').unlink();(target/'attempt-000001-result.json.receipt.json').unlink()
  failed=False
  try:m.guard()
  except AssertionError as e:failed='Orphan' in str(e)
  assert failed,'Orphan must be refused'
  j={'kind':'trade5m','start':0,'endExclusive':600000,'step':300000};body={'retCode':0,'result':{'symbol':'BTCUSDT','category':'linear','list':[['300000','100','102','99','101','2','201'],['0','100','101','99','100','3','300']]}}
  assert len(m.parse(json.dumps(body).encode(),j))==2;body['result']['list'][0][0]='600000'
  failed=False
  try:m.parse(json.dumps(body).encode(),j)
  except AssertionError:failed=True
  assert failed,'Out-of-range bars must be refused'
  print('Perpetual data fixtures passed: exact attempt names, raw/result exclusion, immutable receipts, orphan refusal, no-network cooldown, schema/grid validation.')
 finally:
  resolved=target.resolve();assert str(resolved).startswith(str(parent.resolve())+m.os.sep);shutil.rmtree(str(resolved))


def finalization(mismatch=False):
 parent=ROOT/'reports/test-tmp';target=pathlib.Path(tempfile.mkdtemp(prefix='perp-finalize-fixture-',dir=str(parent)))
 m.ROOT=target;m.BASE=target;m.OUT=target/'new';m.OUT.mkdir();m.FUND=target/'fund';m.FUND.mkdir();m.START=m.FROM=0;m.END=14400000
 try:
  m.write('plan.json',{'parentRequests':194})
  raw=b'[{"time":0,"value":0.0001}]';(m.FUND/'funding-normalized.json').write_bytes(raw);(m.FUND/'funding-normalized.json.receipt.json').write_bytes(m.rawjson({'sha256':m.h(raw)}))
  for j in m.jobs():
   rows=[{'time':k//1000,'open':100.,'high':101.,'low':99.,'close':100.,'volume':0. if j['kind']=='mark5m' else 48. if j['kind']=='native4h' else 1.,'turnover':0. if j['kind']=='mark5m' else 4800. if j['kind']=='native4h' else 100.} for k in range(j['start'],j['endExclusive'],j['step'])]
   if mismatch and j['kind']=='native4h':rows[0]['volume']=47.
   source=j['key']+'.raw';(target/source).write_bytes(b'fixture')
   m.write('window-'+j['key']+'.json',{'job':j,'rows':rows,'rawFile':source,'rawHash':m.h(b'fixture')})
  if mismatch:
   failed=False
   try:m.finalize({'parentRequests':194})
   except RuntimeError:failed=True
   assert failed and (m.OUT/'admission-error.json').exists() and not (m.OUT/'input.json').exists()
  else:
   with contextlib.redirect_stdout(io.StringIO()):m.finalize({'parentRequests':194})
   d=m.verified(m.OUT,'completion.json');r=m.verified(m.OUT,'results.json')
   assert len(r['windowHashes'])==3 and r['trade5mBars']==48 and r['mark5mBars']==48 and r['signal4hBars']==1
   assert all(not f.endswith('.receipt.json') for f in r['windowHashes'])
   assert d['resultHash']==m.h((m.OUT/'results.json').read_bytes()) and d['inputHash']==m.h((m.OUT/'input.json').read_bytes())
 finally:
  assert str(target.resolve()).startswith(str(parent.resolve())+m.os.sep);shutil.rmtree(str(target))
def migration():
 parent=ROOT/'reports/test-tmp';target=pathlib.Path(tempfile.mkdtemp(prefix='perp-migrate-fixture-',dir=str(parent)));m.ROOT=target;m.BASE=target;m.OUT=target/'old';m.OUT.mkdir();(target/'scripts').mkdir();(target/'scripts/btc_perp_history_v4.py').write_bytes(b'old-frozen-source')
 try:
  m.write('plan.json',{'sourceHash':m.h(b'old-frozen-source'),'parentFiles':{},'initialCooldownUntil':m.now()+1000,'parentRequests':194})
  j=m.jobs()[0]
  for i in [1,2]:
   n='attempt-'+str(i).zfill(6)
   m.write(n+'.json',{'job':j,'ordinalForWindow':i})
   m.write(n+'-result.json',{'success':False,'attentionRequired':False,'nextAllowedAt':m.now()+3600})
  old=m.OUT;m.OUT=target/'new';m.OUT.mkdir();p=m.migrate(old)
  state=m.current(p);assert state['httpAttempts']==196 and len(m.attempts())==2 and m.attempts()[-1]['ordinalForWindow']==2
  assert state['nextAllowedAt']==max(m.verified(old,'attempt-'+str(i).zfill(6)+'-result.json')['nextAllowedAt'] for i in [1,2])
  assert m.guard()==p
 finally:
  assert str(target.resolve()).startswith(str(parent.resolve())+m.os.sep);shutil.rmtree(str(target))
if __name__=='__main__':
 lifecycle();finalization();finalization(True);migration()
 print('V5 full admission, receipt exclusion, mismatch refusal, migration attempts/cooldown/retry preservation passed; fixtures only, no network.')
