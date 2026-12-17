$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$nodePath = (Get-Command node -ErrorAction Stop).Source
$runtimePath = Join-Path $repo 'config/local/btc-fixed-study-runtime.json'
$mutex = New-Object System.Threading.Mutex($false, 'Local\ZguaBtcFixedStudy')
if (!$mutex.WaitOne(10000)) { throw 'Study launcher busy.' }
try {
    if (Test-Path -LiteralPath $runtimePath) {
        $runtime = Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
        $existing = Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
        if ($existing -and $existing.Path -eq $runtime.nodePath -and $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$runtime.startedAt).ToUniversalTime().Ticks) {
            Write-Output "BTC fixed study already running: $($runtime.pid)"
            exit 0
        }
    }
    if (Test-Path -LiteralPath (Join-Path $repo 'reports/research-campaigns/btc-fixed-history-v1/summary.json')) { Write-Output 'BTC fixed study already completed; results preserved.'; exit 0 }
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $logs = Join-Path $repo 'reports/research-campaigns'
    $process = Start-Process -FilePath $nodePath -ArgumentList 'scripts/watch_btc_fixed_study.js' -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "btc-fixed-study-$stamp-out.log") -RedirectStandardError (Join-Path $logs "btc-fixed-study-$stamp-err.log")
    [ordered]@{pid=$process.Id;nodePath=$nodePath;startedAt=$process.StartTime.ToUniversalTime().ToString('o');root=$repo;paperOnly=$true} | ConvertTo-Json | Set-Content -LiteralPath $runtimePath
    Write-Output "Started hidden BTCUSDT fixed-history study: $($process.Id)"
} finally { $mutex.ReleaseMutex(); $mutex.Dispose(); }
