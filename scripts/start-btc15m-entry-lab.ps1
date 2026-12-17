$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
$nodePath=(Get-Command node -ErrorAction Stop).Source
$runtimePath=Join-Path $repo 'config/local/btc15m-entry-lab-runtime.json'
$dir=Join-Path $repo 'reports/research-campaigns/btc15m-entry-location-v3'
$mutex=New-Object System.Threading.Mutex($false,'Local\ZguaBtc15mEntryLocationV3')
if(!$mutex.WaitOne(10000)){throw 'Entry lab launcher busy'}
try{
    if(Test-Path -LiteralPath $runtimePath){
        $runtime=Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
        $existing=Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
        if($existing -and $existing.Path -eq $runtime.nodePath -and $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$runtime.startedAt).ToUniversalTime().Ticks){Write-Output "BTC 15m entry lab already running: $($runtime.pid)";exit 0}
    }
    $statusPath=Join-Path $dir 'status.json'
    if(Test-Path -LiteralPath (Join-Path $dir 'worker.lock')){throw 'Entry experiment lock exists without a verified live worker; audit it before restart'}
    if(Test-Path -LiteralPath $statusPath){
        $status=Get-Content -LiteralPath $statusPath -Raw | ConvertFrom-Json
        if($status.phase -eq 'complete'){Write-Output 'Entry experiment completed; preserve its reports.';exit 0}
        if($status.phase -eq 'failed'){throw 'Entry experiment failed; audit its saved error instead of automatically repeating it'}
    }
    $stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
    $logs=Join-Path $repo 'reports/research-campaigns'
    $process=Start-Process -FilePath $nodePath -ArgumentList @('--max-old-space-size=2048','scripts/btc15m_entry_lab.js','--watch') -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "btc15m-entry-location-v3-$stamp-out.log") -RedirectStandardError (Join-Path $logs "btc15m-entry-location-v3-$stamp-err.log")
    [ordered]@{pid=$process.Id;nodePath=$nodePath;startedAt=$process.StartTime.ToUniversalTime().ToString('o');root=$repo;paperOnly=$true;experiment='btc15m-entry-location-v3'} | ConvertTo-Json | Set-Content -LiteralPath $runtimePath
    Write-Output "Started hidden BTCUSDT 15m entry experiment: $($process.Id)"
}finally{$mutex.ReleaseMutex();$mutex.Dispose()}
