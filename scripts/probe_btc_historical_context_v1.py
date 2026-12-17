import concurrent.futures, datetime, hashlib, json, os, pathlib, urllib.parse, urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1]
OUT=ROOT/'reports/research-campaigns/btc-historical-context-probe-v1-20261215'
ANCHORS=['2022-01-01','2023-01-01','2024-01-01','2025-10-01']
def ms(day): return int(datetime.datetime.fromisoformat(day).replace(tzinfo=datetime.timezone.utc).timestamp()*1000)
def digest(b): return hashlib.sha256(b).hexdigest()
def main():
    if os.environ.get('ZGUA_LOCAL_ONLY')!='1': raise RuntimeError('Local-only required')
    if datetime.datetime.now(datetime.timezone.utc)>=datetime.datetime(2026,12,30,23,tzinfo=datetime.timezone.utc): raise RuntimeError('Public collection authorization ended')
    OUT.mkdir(parents=True,exist_ok=True)
    plan={'symbol':'BTCUSDT','category':'linear','purpose':'coverage and schema probes only; no strategy scoring','anchors':ANCHORS,'windowDays':3,'maximumRequests':8,'requestTimeoutSeconds':12,'maximumResponseBytes':1048576,'pagination':False,'reservedOutcomesRead':False,'coverageClaim':'Four small windows do not certify multi-year completeness or point-in-time publication availability.','sources':['https://bybit-exchange.github.io/docs/v5/market/history-fund-rate','https://bybit-exchange.github.io/docs/v5/market/open-interest'],'sourceHash':digest(pathlib.Path(__file__).read_bytes())}
    planraw=json.dumps(plan,sort_keys=True,indent=2).encode()
    planfile=OUT/'plan.json'
    if planfile.exists():
        if planfile.read_bytes()!=planraw: raise RuntimeError('Changed registered probe')
        if (OUT/'results.json').exists():
            raw=(OUT/'results.json').read_bytes();receipt=json.loads((OUT/'results.json.receipt.json').read_text());assert digest(raw)==receipt['sha256'];print('Completed historical context probes verified and preserved');return
        raise RuntimeError('Interrupted probe requires audit; no automatic retry')
    with planfile.open('xb') as f:f.write(planraw)
    (OUT/'plan.json.receipt.json').write_text(json.dumps({'sha256':digest(planraw)}))
    def probe(job):
        kind,day=job;start=ms(day);end=start+3*86400000-1
        params={'category':'linear','symbol':'BTCUSDT','startTime':start,'endTime':end,'limit':200}
        if kind=='oi': params['intervalTime']='4h'
        endpoint='open-interest' if kind=='oi' else 'funding/history'
        url='https://api.bybit.com/v5/market/'+endpoint+'?'+urllib.parse.urlencode(params)
        result={'kind':kind,'windowStart':day,'windowEndExclusiveMs':end+1,'url':url,'requestedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}
        try:
            request=urllib.request.Request(url,headers={'User-Agent':'ZguaHistoricalCoverageAudit/1'})
            with urllib.request.urlopen(request,timeout=12) as response:
                raw=response.read(1048577);result['httpStatus']=response.status
            if len(raw)>1048576:raise RuntimeError('Response byte cap')
            name=kind+'-'+day+'.json'
            with (OUT/name).open('xb') as f:f.write(raw)
            result.update(responseFile=name,responseHash=digest(raw));body=json.loads(raw);result.update(retCode=body.get('retCode'),retMsg=body.get('retMsg'))
            data=body.get('result',{}).get('list',[]);timestamp='timestamp' if kind=='oi' else 'fundingRateTimestamp';times=[int(x[timestamp]) for x in data];result.update(rows=len(data),firstTimestamp=min(times) if times else None,lastTimestamp=max(times) if times else None,duplicateTimestamps=len(times)-len(set(times)),outOfRequestedRange=sum(t<start or t>end for t in times),cursorPresent=bool(body.get('result',{}).get('nextPageCursor')))
            result['usableProbe']=body.get('retCode')==0 and bool(data) and not result['duplicateTimestamps'] and not result['outOfRequestedRange']
        except Exception as exc: result.update(usableProbe=False,error=type(exc).__name__+': '+str(exc))
        return result
    jobs=[(kind,day) for day in ANCHORS for kind in ['funding','oi']]
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor: results=list(executor.map(probe,jobs))
    report={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'planHash':digest(planraw),'results':results,'requestsAttempted':8,'multiYearCoverageCertified':False,'pointInTimePublicationCertified':False,'strategyScoringPerformed':False,'notes':['Empty/error windows remain missing. No synthetic values or current-value backfill.','Funding is a settled historical rate, not a historically available forecast. OI timestamps alone do not prove decision-time publication.','This is derivative context only; any later spot strategy retains spot fees. No account connection or orders.']}
    raw=json.dumps(report,indent=2).encode()
    with (OUT/'results.json').open('xb') as f:f.write(raw)
    (OUT/'results.json.receipt.json').write_text(json.dumps({'sha256':digest(raw)}))
    print(json.dumps({'requests':8,'usableProbeWindows':sum(r.get('usableProbe',False) for r in results),'results':[{k:r.get(k) for k in ['kind','windowStart','rows','retCode','error','usableProbe']} for r in results],'multiYearCoverageCertified':False}))
if __name__=='__main__':main()
