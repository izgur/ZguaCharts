param([string]$EndsAt)
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'spot-supervision-health.ps1')
$deadline=[datetimeoffset]::Parse($EndsAt,[Globalization.CultureInfo]::InvariantCulture).UtcDateTime
if($deadline -le [datetime]::UtcNow -or $deadline -gt [datetime]::UtcNow.AddDays(7)){throw 'Supervisor deadline must be within seven days'}
$mutex=New-Object System.Threading.Mutex($false,'Local\ZguaBtcSpotFlowSupervisorV1')
if(!$mutex.WaitOne(0)){throw 'Spot collection supervisor already active'}
$statusPath=Join-Path $repo 'config/local/btc-spot-flow-supervisor-status.json'
try {
    while([datetime]::UtcNow -lt $deadline.AddSeconds(-30)){
        & (Join-Path $PSScriptRoot 'start-btc-spot-flow.ps1') -EndsAt $deadline.ToString('o')
        if($LASTEXITCODE -and $LASTEXITCODE -ne 0){throw 'Collector identity launcher failed'}
        $runtime=Get-Content -LiteralPath (Join-Path $repo 'config/local/btc-spot-flow-runtime.json') -Raw | ConvertFrom-Json
        $feedPath=Join-Path $repo 'reports/market-flow-spot/status.json'
        $feed=if(Test-Path -LiteralPath $feedPath){Get-Content -LiteralPath $feedPath -Raw | ConvertFrom-Json}else{$null}
        $health=Get-SpotFeedHealth $feed $runtime ([datetime]::UtcNow)
        $status=[ordered]@{at=[datetime]::UtcNow.ToString('o');pid=$PID;collectorPid=$runtime.pid;paperOnly=$true;symbol='BTCUSDT';endsAt=$deadline.ToString('o')}
        foreach($key in $health.Keys){$status[$key]=$health[$key]}
        $status | ConvertTo-Json | Set-Content -LiteralPath $statusPath
        Start-Sleep -Seconds 60
    }
    [ordered]@{at=[datetime]::UtcNow.ToString('o');phase='complete';paperOnly=$true;endsAt=$deadline.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath $statusPath
} catch {
    [ordered]@{at=[datetime]::UtcNow.ToString('o');phase='failed';paperOnly=$true;error=$_.Exception.Message} | ConvertTo-Json | Set-Content -LiteralPath $statusPath
    throw
} finally {$mutex.ReleaseMutex();$mutex.Dispose()}
