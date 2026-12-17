$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'btc-collection-authorization.ps1')
$cap=Get-BtcCollectionEnd $repo
$env:ZGUA_LOCAL_ONLY='1'
$mutex=New-Object System.Threading.Mutex($false,'Local\ZguaBtcLiquidationsDisplayV1')
if(!$mutex.WaitOne(10000)){throw 'Liquidation display launcher busy'}
try {
    $file=Join-Path $repo 'config/local/btc-liquidations-display-runtime.json'
    if(Test-Path -LiteralPath $file){
        $r=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
        $p=Get-Process -Id $r.pid -ErrorAction SilentlyContinue
        if($p -and $p.Path -eq $r.executable -and $p.StartTime.ToUniversalTime().Ticks -eq ([datetime]$r.startedAt).ToUniversalTime().Ticks){Write-Output "Liquidation display already running: $($r.pid)";exit 0}
    }
    $status=Join-Path $repo 'reports/market-liquidations-display/status.json'
    if((Test-Path -LiteralPath $status) -and (Get-Content $status -Raw | ConvertFrom-Json).permanentError){throw 'Permanent collector failure; audit required'}
    $end=[datetime]::UtcNow.AddDays(7).AddMinutes(-1);if($end -gt $cap){$end=$cap}
    $logs=Join-Path $repo 'reports/market-liquidations-display';New-Item -ItemType Directory -Force -Path $logs | Out-Null
    $stamp=Get-Date -Format 'yyyyMMdd-HHmmss';$exe=(Get-Command node).Source
    $p=Start-Process -FilePath $exe -ArgumentList @('scripts/collect_btc_liquidations_display.js',$end.ToString('o')) -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "$stamp-out.log") -RedirectStandardError (Join-Path $logs "$stamp-err.log")
    [ordered]@{pid=$p.Id;executable=$exe;startedAt=$p.StartTime.ToUniversalTime().ToString('o');endsAt=$end.ToString('o');displayOnly=$true;paperOnly=$true;symbol='BTCUSDT'} | ConvertTo-Json | Set-Content -LiteralPath $file
    Write-Output "Started bounded liquidation display: $($p.Id)"
} finally {$mutex.ReleaseMutex();$mutex.Dispose()}
