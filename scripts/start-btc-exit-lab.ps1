$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$nodePath = (Get-Command node -ErrorAction Stop).Source
$runtimePath = Join-Path $repo 'config/local/btc-exit-lab-runtime.json'
$mutex = New-Object System.Threading.Mutex($false, 'Local\ZguaBtcExitLab')
if (!$mutex.WaitOne(10000)) { throw 'Exit lab launcher busy.' }
try {
    if(Test-Path -LiteralPath $runtimePath){
        $runtime=Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
        $existing=Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
        if($existing -and $existing.Path -eq $runtime.nodePath -and $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$runtime.startedAt).ToUniversalTime().Ticks){Write-Output "Exit lab already running: $($runtime.pid)";exit 0}
    }
    if(Test-Path -LiteralPath (Join-Path $repo 'reports/research-campaigns/btc-exit-lab-v1/report.json')){Write-Output 'Exit lab completed; report preserved.';exit 0}
    $stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
    $logs=Join-Path $repo 'reports/research-campaigns'
    $process=Start-Process -FilePath $nodePath -ArgumentList 'scripts/btc_exit_lab.js' -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "btc-exit-lab-$stamp-out.log") -RedirectStandardError (Join-Path $logs "btc-exit-lab-$stamp-err.log")
    [ordered]@{pid=$process.Id;nodePath=$nodePath;startedAt=$process.StartTime.ToUniversalTime().ToString('o');root=$repo;paperOnly=$true} | ConvertTo-Json | Set-Content -LiteralPath $runtimePath
    Write-Output "Started hidden BTCUSDT exit lab: $($process.Id)"
} finally { $mutex.ReleaseMutex();$mutex.Dispose(); }
