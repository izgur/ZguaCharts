param([switch]$RenewAuthorizedInterval)
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
$runtimePath=Join-Path $repo 'config/local/btc-spot-flow-supervisor-runtime.json'
$shell=(Get-Command powershell.exe -ErrorAction Stop).Source
$mutex=New-Object System.Threading.Mutex($false,'Local\ZguaBtcSpotSupervisorLauncherV1')
if(!$mutex.WaitOne(10000)){throw 'Spot supervisor launcher busy'}
try {
    $authorizedDeadline=$null
    if($RenewAuthorizedInterval){
        $authorization=Get-Content -LiteralPath (Join-Path $repo 'config/local/btc-research-collection-authorization.json') -Raw | ConvertFrom-Json
        if($authorization.symbol -ne 'BTCUSDT' -or $authorization.paperOnly -ne $true -or $authorization.publicDataOnly -ne $true){throw 'Invalid collection authorization scope'}
        $authorizedDeadline=[datetimeoffset]::Parse($authorization.endsAt).UtcDateTime
        if($authorizedDeadline -le [datetime]::UtcNow){throw 'Authorized research collection window ended; review required'}
    }
    if(Test-Path -LiteralPath $runtimePath){
        $runtime=Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
        $existing=Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
        if($existing -and $existing.Path -eq $runtime.shellPath -and $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$runtime.startedAt).ToUniversalTime().Ticks){Write-Output "Spot supervisor already running: $($runtime.pid)";exit 0}
        if([datetimeoffset]::Parse($runtime.endsAt).UtcDateTime -le [datetime]::UtcNow -and !$RenewAuthorizedInterval){throw 'Previous supervisor interval ended; authorize a new interval explicitly'}
    }
    $deadline=if($runtime){$runtime.endsAt}else{[datetime]::UtcNow.AddDays(7).AddMinutes(-1).ToString('o')}
    if($RenewAuthorizedInterval){
        if(!$runtime -or [datetimeoffset]::Parse($runtime.endsAt).UtcDateTime -le [datetime]::UtcNow){
            $chunkEnd=[datetime]::UtcNow.AddDays(7).AddMinutes(-1)
            if($chunkEnd -gt $authorizedDeadline){$chunkEnd=$authorizedDeadline}
            $deadline=$chunkEnd.ToString('o')
        } elseif([datetimeoffset]::Parse($deadline).UtcDateTime -gt $authorizedDeadline){throw 'Saved interval exceeds authorization; audit required'}
    }
    $stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
    $logs=Join-Path $repo 'reports/market-flow-spot'
    New-Item -ItemType Directory -Force -Path $logs | Out-Null
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $runtimePath) | Out-Null
    $process=Start-Process -FilePath $shell -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/watch-btc-spot-flow.ps1','-EndsAt',$deadline) -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "supervisor-$stamp-out.log") -RedirectStandardError (Join-Path $logs "supervisor-$stamp-err.log")
    [ordered]@{pid=$process.Id;shellPath=$shell;startedAt=$process.StartTime.ToUniversalTime().ToString('o');endsAt=$deadline;paperOnly=$true} | ConvertTo-Json | Set-Content -LiteralPath $runtimePath
    Write-Output "Started hidden bounded public spot supervisor: $($process.Id), ending $deadline"
} finally {$mutex.ReleaseMutex();$mutex.Dispose()}
