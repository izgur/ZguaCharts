$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'btc-collection-authorization.ps1')
$end=Get-BtcCollectionEnd $repo
$mutex=New-Object System.Threading.Mutex($false,'Local\ZguaBtcEventFlowSupervisorV1')
if(!$mutex.WaitOne(0)){throw 'Event-flow supervisor already active'}
$statusFile=Join-Path $repo 'config/local/btc-event-supervisor-health.json'
$runtimeFile=Join-Path $repo 'config/local/btc-event-runtime.json'
$feedFile=Join-Path $repo 'reports/market-event-flow-v1/status.json'
$shell=(Get-Command powershell.exe).Source
try {
    while([datetime]::UtcNow -lt $end){
        if((Get-BtcCollectionEnd $repo) -ne $end){throw 'Authorization changed; audit required'}
        $feed=if(Test-Path $feedFile){Get-Content $feedFile -Raw | ConvertFrom-Json}else{$null}
        if($feed -and $feed.permanentError){throw 'Permanent event recorder failure; do not reset'}
        $r=if(Test-Path $runtimeFile){Get-Content $runtimeFile -Raw | ConvertFrom-Json}else{$null}
        $p=if($r){Get-Process -Id $r.pid -ErrorAction SilentlyContinue}else{$null}
        $active=$r -and $p -and $p.Path -eq $r.executable -and $p.StartTime.ToUniversalTime().Ticks -eq ([datetime]$r.startedAt).ToUniversalTime().Ticks
        if(!$active){
            $chunk=[datetime]::UtcNow.AddDays(7).AddMinutes(-1)
            if($r -and ([datetimeoffset]::Parse($r.endsAt).UtcDateTime -gt [datetime]::UtcNow)){$chunk=[datetimeoffset]::Parse($r.endsAt).UtcDateTime}
            if($chunk -gt $end){$chunk=$end}
            & $shell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'start-btc-collection-support.ps1') -Worker event -EndsAt $chunk.ToString('o')
            if($LASTEXITCODE -ne 0){throw 'Event recorder launcher failed'}
            $r=Get-Content $runtimeFile -Raw | ConvertFrom-Json
        }
        $feed=if(Test-Path $feedFile){Get-Content $feedFile -Raw | ConvertFrom-Json}else{$null}
        $fresh=$feed -and $feed.pid -eq $r.pid -and $feed.connected -and $feed.subscribed -and $feed.bookReady -and $feed.lastMessageAt -and ([datetime]::UtcNow-([datetime]$feed.lastMessageAt).ToUniversalTime()).TotalSeconds -le 180
        $age=([datetime]::UtcNow-([datetime]$r.startedAt).ToUniversalTime()).TotalSeconds
        [ordered]@{at=[datetime]::UtcNow.ToString('o');pid=$PID;symbol='BTCUSDT';paperOnly=$true;phase=$(if($fresh){'monitoring'}elseif($age -lt 180){'warming-up'}else{'degraded'});attentionRequired=(!$fresh -and $age -ge 180);collectorPid=$r.pid;endsAt=$end.ToString('o');activeIntervalEnd=$r.endsAt} | ConvertTo-Json | Set-Content $statusFile
        Start-Sleep -Seconds 20
    }
} catch {
    [ordered]@{at=[datetime]::UtcNow.ToString('o');phase='failed';paperOnly=$true;attentionRequired=$true;error=$_.Exception.Message} | ConvertTo-Json | Set-Content $statusFile
    throw
} finally {$mutex.ReleaseMutex();$mutex.Dispose()}
