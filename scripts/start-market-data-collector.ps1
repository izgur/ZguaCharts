param([ValidateSet("development", "production")][string]$Environment = "development")
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$python = Join-Path $repo ".venv-production\Scripts\python.exe"
$envFile = if ($Environment -eq "production") { ".env.production" } else { ".env" }
$runtimePath = Join-Path $repo "config\local\market-data-$Environment-runtime.json"
if (!(Test-Path -LiteralPath $python) -or !(Test-Path -LiteralPath (Join-Path $repo $envFile))) { throw "Python runtime or private environment file missing." }
$mutex = New-Object System.Threading.Mutex($false, "Local\ZguaChartsMarketData-$Environment")
if (!$mutex.WaitOne(10000)) { throw "Collector launcher is busy." }
try {
    if (Test-Path -LiteralPath $runtimePath) {
        $runtime = Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
        $existing = Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
        if ($existing -and $existing.Path -eq $runtime.pythonPath -and
            $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$runtime.startedAt).ToUniversalTime().Ticks) {
            Write-Output "Market-data collector already running: $($runtime.pid) ($Environment)"
            exit 0
        }
    }
    $logs = Join-Path $repo "reports\market-data"
    New-Item -ItemType Directory -Force -Path $logs | Out-Null
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $runtimePath) | Out-Null
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $process = Start-Process -FilePath $python -ArgumentList @("scripts/collect_market_data.py", "--env-file", $envFile, "--frames", "1h,4h,1d") -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "$Environment-$stamp-out.log") -RedirectStandardError (Join-Path $logs "$Environment-$stamp-err.log")
    [ordered]@{ pid = $process.Id; pythonPath = $python; root = $repo; environment = $Environment; startedAt = $process.StartTime.ToUniversalTime().ToString("o") } | ConvertTo-Json | Set-Content -LiteralPath $runtimePath
    Write-Output "Started hidden market-data collector: $($process.Id) ($Environment)"
} finally { $mutex.ReleaseMutex(); $mutex.Dispose(); }
