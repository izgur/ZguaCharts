$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'research-observer-disposition.ps1')
foreach($frame in @('1h','4h')){Assert-ResearchObserverRestartAllowed (Join-Path $repo "reports/research-campaigns/btc-$frame-priceaction-v1")}
$nodePath = (Get-Command node -ErrorAction Stop).Source
foreach ($frame in @('1h','4h')) {
    if (!(Test-Path -LiteralPath (Join-Path $repo "reports/research-campaigns/btc-$frame-priceaction-v1/dataset.json"))) { throw "Prepare the frozen $frame dataset first." }
}
$runtimePath = Join-Path $repo 'config/local/btc-timeframes-watch-runtime.json'
$mutex = New-Object System.Threading.Mutex($false, 'Local\ZguaBtcTimeframesWatch')
if (!$mutex.WaitOne(10000)) { throw 'Launcher busy.' }
try {
    if (Test-Path -LiteralPath $runtimePath) {
        $runtime = Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
        $existing = Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
        if ($existing -and $existing.Path -eq $runtime.nodePath -and $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$runtime.startedAt).ToUniversalTime().Ticks) {
            Write-Output "BTC 1h/4h watch already running: $($runtime.pid)"
            exit 0
        }
    }
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $logs = Join-Path $repo 'reports/research-campaigns'
    $process = Start-Process -FilePath $nodePath -ArgumentList 'scripts/watch_btc_timeframes.js' -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "btc-timeframes-$stamp-out.log") -RedirectStandardError (Join-Path $logs "btc-timeframes-$stamp-err.log")
    [ordered]@{pid=$process.Id;nodePath=$nodePath;startedAt=$process.StartTime.ToUniversalTime().ToString('o');root=$repo;paperOnly=$true} | ConvertTo-Json | Set-Content -LiteralPath $runtimePath
    Write-Output "Started hidden sequential BTCUSDT 1h/4h research: $($process.Id)"
} finally { $mutex.ReleaseMutex(); $mutex.Dispose(); }
