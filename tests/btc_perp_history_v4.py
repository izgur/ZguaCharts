import contextlib,hashlib,importlib.util,io,json,pathlib,shutil,tempfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('history',ROOT/'scripts/btc_perp_history_v4.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def main():
 parent=ROOT/'reports/test-tmp';parent.mkdir(parents=True,exist_ok=True);target=pathlib.Path(tempfile.mkdtemp(prefix='perp-history-fixture-',dir=str(parent)));m.OUT=target
 try:
  m.os.environ['ZGUA_LOCAL_ONLY']='1';m.write('plan.json',{'sourceHash':m.h((ROOT/'scripts/btc_perp_history_v4.py').read_bytes()),'parentFiles':{},'initialCooldownUntil':m.now()+3600,'parentRequests':194})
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
if __name__=='__main__':main()
