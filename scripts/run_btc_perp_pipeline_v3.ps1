$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath 'D:\Codex\Codex\2026-05-21\tradingviewkiller-please-initialize-the-project-and'
$env:ZGUA_LOCAL_ONLY = '1'
$pipelineDir = Join-Path (Get-Location).Path 'reports/research-campaigns/btc-perp-pipeline-v1'
[IO.Directory]::CreateDirectory($pipelineDir) | Out-Null
$pipelineLock = Join-Path $pipelineDir 'worker.lock'
$taskToken = [guid]::NewGuid().ToString()
$stream = [IO.File]::Open($pipelineLock, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
try {
  $bytes = [Text.Encoding]::UTF8.GetBytes((@{pid=$PID;token=$taskToken;at=[datetime]::UtcNow.ToString('o')} | ConvertTo-Json -Compress))
  $stream.Write($bytes,0,$bytes.Length)
} finally { $stream.Dispose() }
try {
  $preflightRaw = & python scripts/btc_perp_history_v5.py status
  if ($LASTEXITCODE -ne 0) { throw 'Preflight data status failed.' }
  $preflight = $preflightRaw | ConvertFrom-Json
  $waitSeconds = [double]$preflight.nextAllowedAt - [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()/1000.0
  if ($preflight.phase -eq 'pending' -and $waitSeconds -gt 0 -and $waitSeconds -le 180) {
    $boundedUntil = [DateTimeOffset]::UtcNow.AddSeconds(180)
    while ($waitSeconds -gt 0 -and [DateTimeOffset]::UtcNow -lt $boundedUntil) {
      Start-Sleep -Milliseconds ([int][Math]::Ceiling([Math]::Min(45.0,[double]$waitSeconds)*1000))
      $waitSeconds = [double]$preflight.nextAllowedAt - [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()/1000.0
    }
  }
  & python scripts/btc_perp_history_v5.py step
  if ($LASTEXITCODE -ne 0) { throw 'Perpetual history failed; preserve every attempt and audit before retry.' }
  $dataStateRaw = & python scripts/btc_perp_history_v5.py status
  if ($LASTEXITCODE -ne 0) { throw 'Perpetual history status failed.' }
  $dataState = $dataStateRaw | ConvertFrom-Json
  if ($dataState.phase -eq 'attention-required') { throw 'Historical data requires audit; no strategy scoring.' }
  if ($dataState.phase -ne 'complete') {
    $dataStateRaw
    return
  }
  & node scripts/btc_4h_perp_activity_v3.js register
  if ($LASTEXITCODE -ne 0) { throw 'Frozen perpetual registration changed.' }
  & node scripts/btc_4h_perp_activity_v3.js prepare
  if ($LASTEXITCODE -ne 0) { throw 'Native perpetual execution admission failed.' }
  & node scripts/btc_4h_perp_activity_v3.js step
  if ($LASTEXITCODE -ne 0) { throw 'Perpetual strategy batch failed; preserve all attempts.' }
  & node scripts/btc_4h_perp_activity_v3.js status
  if ($LASTEXITCODE -ne 0) { throw 'Perpetual strategy status failed.' }
} finally {
  $owner = Get-Content -LiteralPath $pipelineLock -Raw | ConvertFrom-Json
  if ($owner.token -ne $taskToken) { throw 'Pipeline lock ownership changed; preserve for audit.' }
  Remove-Item -LiteralPath $pipelineLock
}
