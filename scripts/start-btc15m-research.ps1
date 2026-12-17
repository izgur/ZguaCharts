param([string]$Dataset = "reports/research-campaigns/btc15m-priceaction-v2")
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'research-observer-disposition.ps1')
Assert-ResearchObserverRestartAllowed (Join-Path $repo $Dataset)
$nodePath = (Get-Command node -ErrorAction Stop).Source
if (!(Test-Path -LiteralPath (Join-Path $repo (Join-Path $Dataset "dataset.json")))) { throw "Prepare/fork the frozen BTC 15m research dataset first." }
$runtimePath = Join-Path $repo "config/local/btc15m-research-watch-runtime.json"
$mutex = New-Object System.Threading.Mutex($false, "Local\ZguaBtc15mResearchWatch")
if (!$mutex.WaitOne(10000)) { throw "Research launcher busy." }
try {
    if (Test-Path -LiteralPath $runtimePath) {
        $runtime = Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
        $existing = Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
        if ($existing -and $existing.Path -eq $runtime.nodePath -and
            $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$runtime.startedAt).ToUniversalTime().Ticks) {
            Write-Output "BTC 15m research watch already running: $($runtime.pid)"
            exit 0
        }
    }
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $logs = Join-Path $repo "reports/research-campaigns"
    $process = Start-Process -FilePath $nodePath -ArgumentList @("scripts/watch_btc15m_research.js", $Dataset, "900") -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "btc15m-watch-$stamp-out.log") -RedirectStandardError (Join-Path $logs "btc15m-watch-$stamp-err.log")
    [ordered]@{pid=$process.Id;nodePath=$nodePath;root=$repo;startedAt=$process.StartTime.ToUniversalTime().ToString("o");dataset=$Dataset;paperOnly=$true} | ConvertTo-Json | Set-Content -LiteralPath $runtimePath
    Write-Output "Started hidden BTCUSDT 15m continuous research: $($process.Id)"
} finally { $mutex.ReleaseMutex(); $mutex.Dispose(); }
