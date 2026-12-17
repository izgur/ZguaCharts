param([string]$EndsAt='')
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$runtimePath = Join-Path $repo 'config\local\btc-spot-flow-runtime.json'
$nodePath = (Get-Command node -ErrorAction Stop).Source
if (Test-Path -LiteralPath $runtimePath) {
    $runtime = Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
    $existing = Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
    if ($existing -and $existing.Path -eq $runtime.nodePath -and
        $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$runtime.startedAt).ToUniversalTime().Ticks) {
        if ($EndsAt) {
            $statusPath = Join-Path $repo 'reports\market-flow-spot\status.json'
            $savedDeadline = $runtime.endsAt
            if (-not $savedDeadline -and (Test-Path -LiteralPath $statusPath)) {
                $collectorStatus = Get-Content -LiteralPath $statusPath -Raw | ConvertFrom-Json
                if ($collectorStatus.pid -eq $existing.Id) { $savedDeadline = $collectorStatus.endsAt }
            }
            if (-not $savedDeadline -or [datetimeoffset]::Parse($savedDeadline) -gt [datetimeoffset]::Parse($EndsAt)) {
                throw 'Existing collector deadline is unknown or exceeds requested cap; preserve it and audit explicitly'
            }
        }
        Write-Output "BTC spot collector already running: $($runtime.pid)"
        exit 0
    }
}
$logDir = Join-Path $repo 'reports\market-flow-spot'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $runtimePath) | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$arguments=@('scripts/collect_btc_spot_flow.js')
if($EndsAt){
    $deadline=[datetimeoffset]::Parse($EndsAt,[Globalization.CultureInfo]::InvariantCulture).UtcDateTime
    if($deadline -le [datetime]::UtcNow -or $deadline -gt [datetime]::UtcNow.AddDays(7)){throw 'Invalid collector deadline'}
    $arguments+=$deadline.ToString('o')
}
$process = Start-Process -FilePath $nodePath -ArgumentList $arguments -WorkingDirectory $repo -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $logDir "collector-$stamp-out.log") `
    -RedirectStandardError (Join-Path $logDir "collector-$stamp-err.log")
[ordered]@{pid=$process.Id; nodePath=$nodePath; root=$repo; startedAt=$process.StartTime.ToUniversalTime().ToString('o'); endsAt=$(if($EndsAt){$deadline.ToString('o')}else{[datetime]::UtcNow.AddDays(7).ToString('o')})} |
    ConvertTo-Json | Set-Content -LiteralPath $runtimePath
Write-Output "Started hidden BTC spot collector: $($process.Id)"
