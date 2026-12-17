param([string]$EndsAt='')
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$runtimePath = Join-Path $repo "config\local\paper-watcher-runtime.json"
$nodePath = (Get-Command node -ErrorAction Stop).Source
. (Join-Path $PSScriptRoot 'btc-collection-authorization.ps1')
. (Join-Path $PSScriptRoot 'btc-recovery-policy.ps1')
$authorized=Get-BtcCollectionEnd $repo
$mutex=New-Object System.Threading.Mutex($false,'Local\ZguaPaperWatcherLauncherV2')
if(!$mutex.WaitOne(10000)){throw 'Paper watcher launcher busy'}
try {
if (Test-Path -LiteralPath $runtimePath) {
    $runtime = Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
    $existing = Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
    if ($existing -and $existing.Path -eq $runtime.nodePath -and
        $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$runtime.startedAt).ToUniversalTime().Ticks) {
        Write-Output "Paper watcher already running: $($runtime.pid)"
        exit 0
    }
}
$boundedHealth=Join-Path $repo 'config/local/bounded-paper-health.json'
if($runtime -and $runtime.boundedWrapper){
    $h=if(Test-Path -LiteralPath $boundedHealth){Get-Content $boundedHealth -Raw | ConvertFrom-Json}else{$null}
    if((Get-BtcWorkerRecoveryDecision $runtime $null $h ([datetime]::UtcNow) $authorized) -ne 'restore'){throw 'Ambiguous or failed paper wrapper; audit before restart'}
}
$stamp = [datetime]::UtcNow.ToString('yyyyMMdd')
$launchStamp = Get-Date -Format "yyyyMMdd-HHmmss"
$log = "reports/paper-multi/watchdog-rs-shortlist-$stamp.jsonl"
$end=[datetime]::UtcNow.AddDays(7).AddMinutes(-1)
if($EndsAt){$end=[datetimeoffset]::Parse($EndsAt).UtcDateTime}
if($end -gt $authorized){$end=$authorized}
if($end -le [datetime]::UtcNow -or $end -gt [datetime]::UtcNow.AddDays(7)){throw 'Invalid paper worker interval'}
$process = Start-Process -FilePath $nodePath -ArgumentList @('scripts/run_bounded_research_worker.js','paper',$end.ToString('o')) -WorkingDirectory $repo -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $repo "reports\paper-multi\watcher-$launchStamp-out.log") `
    -RedirectStandardError (Join-Path $repo "reports\paper-multi\watcher-$launchStamp-err.log")
[ordered]@{ pid = $process.Id; nodePath = $nodePath; root = $repo;
    startedAt = $process.StartTime.ToUniversalTime().ToString("o"); log = $log; boundedWrapper=$true; endsAt=$end.ToString('o') } |
    ConvertTo-Json | Set-Content -LiteralPath $runtimePath
Write-Output "Started hidden paper watcher: $($process.Id)"
} finally {$mutex.ReleaseMutex();$mutex.Dispose()}
