$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'btc-collection-authorization.ps1')
$end=Get-BtcCollectionEnd $repo
$mutex=New-Object System.Threading.Mutex($false,'Local\ZguaBtcCollectionContinuityV1')
if(!$mutex.WaitOne(0)){throw 'Continuity guardian already active'}
$statusPath=Join-Path $repo 'config/local/btc-continuity-health.json'
$shell=(Get-Command powershell.exe).Source
$lastProbe=[datetime]::MinValue
try {
    while([datetime]::UtcNow -lt $end){
        $cap=Get-BtcCollectionEnd $repo
        if($cap -ne $end){throw 'Authorization changed; manual review required'}
        $shadowPath=Join-Path $repo 'reports/market-execution-shadow/status.json'
        $shadow=if(Test-Path -LiteralPath $shadowPath){Get-Content $shadowPath -Raw | ConvertFrom-Json}else{$null}
        if($shadow -and $shadow.permanentError){throw 'Permanent shadow failure requires audit; do not restart automatically'}
        & $shell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'start-btc-spot-supervisor.ps1') -RenewAuthorizedInterval
        if($LASTEXITCODE -ne 0){throw 'Spot supervisor renewal failed'}
        $runtime=Get-Content (Join-Path $repo 'config/local/btc-spot-flow-supervisor-runtime.json') -Raw | ConvertFrom-Json
        $chunk=[datetimeoffset]::Parse($runtime.endsAt).UtcDateTime
        if($chunk -gt $end){throw 'Worker interval exceeds authorization'}
        if($chunk -gt [datetime]::UtcNow){
            & $shell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'start-btc-collection-support.ps1') -Worker shadow -EndsAt $chunk.ToString('o')
            if($LASTEXITCODE -ne 0){throw 'Shadow launcher failed'}
        }
        $feed=Get-Content (Join-Path $repo 'reports/market-flow-spot/status.json') -Raw | ConvertFrom-Json
        $fresh=$feed.connected -and $feed.bookReady -and $feed.lastMessageAt -and ([datetime]::UtcNow-([datetime]$feed.lastMessageAt).ToUniversalTime()).TotalSeconds -lt 180
        $shadowFresh=$shadow -and $shadow.connected -and $shadow.bookReady -and $shadow.lastQuoteAt -and ([datetime]::UtcNow-([datetime]$shadow.lastQuoteAt).ToUniversalTime()).TotalSeconds -lt 180
        if(!$fresh -and ([datetime]::UtcNow-$lastProbe).TotalSeconds -ge 300){
            & (Get-Command node).Source (Join-Path $PSScriptRoot 'probe_btc_public_connectivity.js')
            $lastProbe=[datetime]::UtcNow
        }
        [ordered]@{at=[datetime]::UtcNow.ToString('o');pid=$PID;paperOnly=$true;symbol='BTCUSDT';phase=$(if($fresh -and $shadowFresh){'monitoring'}else{'degraded'});attentionRequired=(!$fresh -or !$shadowFresh);spotFresh=[bool]$fresh;shadowFresh=[bool]$shadowFresh;endsAt=$end.ToString('o');activeIntervalEnd=$chunk.ToString('o');policy='Renew absent/expired workers only; never kill or extend active workers'} | ConvertTo-Json | Set-Content -LiteralPath $statusPath
        Start-Sleep -Seconds 20
    }
    [ordered]@{at=[datetime]::UtcNow.ToString('o');phase='authorized-window-ended';paperOnly=$true} | ConvertTo-Json | Set-Content -LiteralPath $statusPath
} catch {
    [ordered]@{at=[datetime]::UtcNow.ToString('o');phase='failed';paperOnly=$true;attentionRequired=$true;error=$_.Exception.Message} | ConvertTo-Json | Set-Content -LiteralPath $statusPath
    throw
} finally {$mutex.ReleaseMutex();$mutex.Dispose()}
