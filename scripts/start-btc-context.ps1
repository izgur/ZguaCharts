param()
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'btc-collection-authorization.ps1')
$cap=Get-BtcCollectionEnd $repo
$env:ZGUA_LOCAL_ONLY='1'
$mutex=New-Object System.Threading.Mutex($false,'Local\ZguaBtcContextDisplayV1')
if(!$mutex.WaitOne(10000)){throw 'Context launcher busy'}
try {
    $file=Join-Path $repo 'config/local/btc-context-runtime.json'
    if(Test-Path -LiteralPath $file){
        $r=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
        $p=Get-Process -Id $r.pid -ErrorAction SilentlyContinue
        if($p -and $p.Path -eq $r.executable -and $p.StartTime.ToUniversalTime().Ticks -eq ([datetime]$r.startedAt).ToUniversalTime().Ticks){Write-Output "Context collector already running: $($r.pid)";exit 0}
    }
    $end=[datetime]::UtcNow.AddDays(7).AddMinutes(-1)
    if($end -gt $cap){$end=$cap}
    if($end -le [datetime]::UtcNow){throw 'Collection authorization ended'}
    $python=Join-Path $repo '.venv-production/Scripts/python.exe'
    $logs=Join-Path $repo 'reports/market-data'
    New-Item -ItemType Directory -Force -Path $logs | Out-Null
    $stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
    $p=Start-Process -FilePath $python -ArgumentList @('scripts/collect_btc_context.py','--ends-at',$end.ToString('o')) -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "btc-context-$stamp-out.log") -RedirectStandardError (Join-Path $logs "btc-context-$stamp-err.log")
    [ordered]@{pid=$p.Id;executable=$python;startedAt=$p.StartTime.ToUniversalTime().ToString('o');endsAt=$end.ToString('o');displayOnly=$true;localOnly=$true;symbol='BTCUSDT'} | ConvertTo-Json | Set-Content -LiteralPath $file
    Write-Output "Started bounded display collector: $($p.Id)"
} finally {$mutex.ReleaseMutex();$mutex.Dispose()}
