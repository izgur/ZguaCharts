param([string]$Campaign='btc-diagnostics-20261029')
$ErrorActionPreference='Stop'
if($Campaign -notmatch '^btc-diagnostics-[a-zA-Z0-9-]+$'){throw 'Invalid campaign name'}
$repo=Split-Path -Parent $PSScriptRoot
$nodePath=(Get-Command node -ErrorAction Stop).Source
$dir=Join-Path $repo "reports/research-campaigns/$Campaign"
$runtimePath=Join-Path $repo 'config/local/btc-diagnostics-runtime.json'
$mutex=New-Object System.Threading.Mutex($false,'Local\ZguaBtcDiagnostics')
if(!$mutex.WaitOne(10000)){throw 'Diagnostics launcher busy'}
try{
    if(Test-Path -LiteralPath $runtimePath){
        $runtime=Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
        $existing=Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
        if($existing -and $existing.Path -eq $runtime.nodePath -and $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$runtime.startedAt).ToUniversalTime().Ticks){Write-Output "Diagnostics already running: $($runtime.pid)";exit 0}
    }
    if(Test-Path -LiteralPath (Join-Path $dir 'audit.started.json')){throw 'Campaign already started; preserve results and audit any interruption instead of repeating it'}
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $relative="reports/research-campaigns/$Campaign"
    $process=Start-Process -FilePath $nodePath -ArgumentList @('scripts/btc_research_diagnostics.js',$relative) -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $dir 'worker-out.log') -RedirectStandardError (Join-Path $dir 'worker-err.log')
    [ordered]@{pid=$process.Id;nodePath=$nodePath;startedAt=$process.StartTime.ToUniversalTime().ToString('o');root=$repo;campaign=$relative;paperOnly=$true} | ConvertTo-Json | Set-Content -LiteralPath $runtimePath
    Write-Output "Started hidden BTCUSDT diagnostics: $($process.Id); $relative"
}finally{$mutex.ReleaseMutex();$mutex.Dispose()}
