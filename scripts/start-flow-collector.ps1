param([string]$EndsAt='')
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$runtimePath = Join-Path $repo "config\local\flow-collector-runtime.json"
$nodePath = (Get-Command node -ErrorAction Stop).Source
. (Join-Path $PSScriptRoot 'btc-collection-authorization.ps1')
. (Join-Path $PSScriptRoot 'btc-recovery-policy.ps1')
$authorized=Get-BtcCollectionEnd $repo
$mutex=New-Object System.Threading.Mutex($false,'Local\ZguaLinearCollectorLauncherV2')
if(!$mutex.WaitOne(10000)){throw 'Linear collector launcher busy'}
try {
if (Test-Path -LiteralPath $runtimePath) {
    $runtime = Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
    $existing = Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
    if ($existing -and $existing.Path -eq $runtime.nodePath -and
        $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$runtime.startedAt).ToUniversalTime().Ticks) {
        Write-Output "Flow collector already running: $($runtime.pid)"
        exit 0
    }
}
$boundedHealth=Join-Path $repo 'config/local/bounded-linear-health.json'
if($runtime -and $runtime.boundedWrapper){
    $h=if(Test-Path -LiteralPath $boundedHealth){Get-Content $boundedHealth -Raw | ConvertFrom-Json}else{$null}
    if((Get-BtcWorkerRecoveryDecision $runtime $null $h ([datetime]::UtcNow) $authorized) -ne 'restore'){throw 'Ambiguous or failed linear wrapper; audit before restart'}
}
$stamp = Get-Date -Format "yyyyMMdd"
$launchStamp=Get-Date -Format 'yyyyMMdd-HHmmss'
$end=[datetime]::UtcNow.AddDays(7).AddMinutes(-1)
if($EndsAt){$end=[datetimeoffset]::Parse($EndsAt).UtcDateTime}
if($end -gt $authorized){$end=$authorized}
if($end -le [datetime]::UtcNow -or $end -gt [datetime]::UtcNow.AddDays(7)){throw 'Invalid linear worker interval'}
$process = Start-Process -FilePath $nodePath -ArgumentList @('scripts/run_bounded_research_worker.js','linear',$end.ToString('o')) -WorkingDirectory $repo -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $repo "reports\market-flow\collector-$launchStamp-out.log") `
    -RedirectStandardError (Join-Path $repo "reports\market-flow\collector-$launchStamp-err.log")
[ordered]@{ pid = $process.Id; nodePath = $nodePath; root = $repo;
    startedAt = $process.StartTime.ToUniversalTime().ToString("o"); boundedWrapper=$true; endsAt=$end.ToString('o') } |
    ConvertTo-Json | Set-Content -LiteralPath $runtimePath
Write-Output "Started hidden flow collector: $($process.Id)"
} finally {$mutex.ReleaseMutex();$mutex.Dispose()}
