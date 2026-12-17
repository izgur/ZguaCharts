param([ValidateSet('guardian','shadow','recovery','event','event-supervisor')][string]$Worker,[string]$EndsAt='')
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'btc-collection-authorization.ps1')
$authorized=Get-BtcCollectionEnd $repo
$mutex=New-Object System.Threading.Mutex($false,"Local\ZguaBtcSupportLauncher-$Worker-V1")
if(!$mutex.WaitOne(10000)){throw 'Support launcher busy'}
try {
    $file=Join-Path $repo "config/local/btc-$Worker-runtime.json"
    if(Test-Path -LiteralPath $file){
        $r=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
        $p=Get-Process -Id $r.pid -ErrorAction SilentlyContinue
        if($p -and $p.Path -eq $r.executable -and $p.StartTime.ToUniversalTime().Ticks -eq ([datetime]$r.startedAt).ToUniversalTime().Ticks){
            if([datetimeoffset]::Parse($r.endsAt).UtcDateTime -gt $authorized){throw 'Active support worker exceeds authorization; audit required'}
            Write-Output "$Worker already running: $($r.pid)"; exit 0
        }
    }
    $end=$authorized
    if($Worker -in @('shadow','event')){
        if(!$EndsAt){throw 'Explicit shadow interval required'}
        $end=[datetimeoffset]::Parse($EndsAt).UtcDateTime
        if($end -le [datetime]::UtcNow -or $end -gt [datetime]::UtcNow.AddDays(7) -or $end -gt $authorized){throw 'Invalid shadow interval'}
    }
    $exe=if($Worker -in @('guardian','recovery','event-supervisor')){(Get-Command powershell.exe).Source}else{(Get-Command node).Source}
    $args=if($Worker -eq 'guardian'){@('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/watch-btc-collection-continuity.ps1')}elseif($Worker -eq 'recovery'){@('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/watch-btc-worker-recovery.ps1')}elseif($Worker -eq 'event-supervisor'){@('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/watch-btc-event-flow.ps1')}elseif($Worker -eq 'event'){@('scripts/collect_btc_event_flow_v1.js',$end.ToString('o'))}else{@('scripts/collect_btc_execution_shadow_v1.js',$end.ToString('o'))}
    $logs=Join-Path $repo 'reports/market-execution-shadow'; New-Item -ItemType Directory -Force -Path $logs | Out-Null
    $stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
    $p=Start-Process -FilePath $exe -ArgumentList $args -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "$Worker-$stamp-out.log") -RedirectStandardError (Join-Path $logs "$Worker-$stamp-err.log")
    [ordered]@{pid=$p.Id;executable=$exe;startedAt=$p.StartTime.ToUniversalTime().ToString('o');endsAt=$end.ToString('o');paperOnly=$true;symbol='BTCUSDT'} | ConvertTo-Json | Set-Content -LiteralPath $file
    Write-Output "Started hidden $Worker worker: $($p.Id), ending $($end.ToString('o'))"
} finally {$mutex.ReleaseMutex();$mutex.Dispose()}
