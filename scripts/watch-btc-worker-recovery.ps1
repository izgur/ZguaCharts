$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'btc-collection-authorization.ps1')
. (Join-Path $PSScriptRoot 'btc-recovery-policy.ps1')
$end=Get-BtcCollectionEnd $repo
$mutex=New-Object System.Threading.Mutex($false,'Local\ZguaBtcPaperLinearRecoveryV1')
if(!$mutex.WaitOne(0)){throw 'Paper/linear recovery worker already active'}
$statusPath=Join-Path $repo 'config/local/btc-worker-recovery-health.json'
$shell=(Get-Command powershell.exe).Source
try {
    while([datetime]::UtcNow -lt $end){
        if((Get-BtcCollectionEnd $repo) -ne $end){throw 'Authorization changed; manual review required'}
        $decisions=@{}
        foreach($role in @('paper','linear')){
            $runtimeName=if($role -eq 'paper'){'paper-watcher-runtime.json'}else{'flow-collector-runtime.json'}
            $file=Join-Path $repo "config/local/$runtimeName"
            $r=if(Test-Path -LiteralPath $file){Get-Content $file -Raw | ConvertFrom-Json}else{$null}
            $p=if($r){Get-Process -Id $r.pid -ErrorAction SilentlyContinue}else{$null}
            $healthFile=Join-Path $repo "config/local/bounded-$role-health.json"
            $h=if($r -and $r.boundedWrapper -and (Test-Path -LiteralPath $healthFile)){Get-Content $healthFile -Raw | ConvertFrom-Json}else{$null}
            if($role -eq 'paper' -and !$h){
                $paperFile=Join-Path $repo 'config/local/paper-watch-health.json'
                if(Test-Path -LiteralPath $paperFile){$h=Get-Content $paperFile -Raw | ConvertFrom-Json}
            }
            $decision=Get-BtcWorkerRecoveryDecision $r $p $h ([datetime]::UtcNow) $end
            $decisions[$role]=$decision
            if($decision -eq 'audit'){throw "Absent $role worker has permanent/attention failure; audit required"}
            if($decision -eq 'restore'){
                $launcher=if($role -eq 'paper'){'start-paper-watch.ps1'}else{'start-flow-collector.ps1'}
                & $shell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot $launcher)
                if($LASTEXITCODE -ne 0){throw "$role recovery launcher failed"}
            }
        }
        [ordered]@{at=[datetime]::UtcNow.ToString('o');pid=$PID;paperOnly=$true;symbol='BTCUSDT';phase='monitoring';attentionRequired=$false;decisions=$decisions;endsAt=$end.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath $statusPath
        Start-Sleep -Seconds 20
    }
    [ordered]@{at=[datetime]::UtcNow.ToString('o');phase='authorized-window-ended';paperOnly=$true} | ConvertTo-Json | Set-Content -LiteralPath $statusPath
} catch {
    [ordered]@{at=[datetime]::UtcNow.ToString('o');phase='failed';paperOnly=$true;attentionRequired=$true;error=$_.Exception.Message} | ConvertTo-Json | Set-Content -LiteralPath $statusPath
    throw
} finally {$mutex.ReleaseMutex();$mutex.Dispose()}
