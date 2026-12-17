$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/btc-recovery-policy.ps1')
$now=[datetime]::UtcNow;$end=$now.AddDays(1)
$r=[pscustomobject]@{nodePath='node';startedAt=$now.ToString('o')}
$p=[pscustomobject]@{Path='node';StartTime=$now}
if((Get-BtcWorkerRecoveryDecision $r $p $null $now $end) -ne 'reuse'){throw 'Active worker must be reused'}
if((Get-BtcWorkerRecoveryDecision $r $null $null $now $end) -ne 'restore'){throw 'Absent healthy worker not restored'}
if((Get-BtcWorkerRecoveryDecision $r $null @{permanentError=$true} $now $end) -ne 'audit'){throw 'Permanent failure restarted'}
if((Get-BtcWorkerRecoveryDecision $r $null @{continueWatching=$false} $now $end) -ne 'audit'){throw 'Failed paper run restarted'}
if((Get-BtcWorkerRecoveryDecision $r $p $null $end $end) -ne 'expired'){throw 'Expired authorization accepted'}
$wrapped=[pscustomobject]@{pid=42;nodePath='node';startedAt=$now.ToString('o');boundedWrapper=$true}
if((Get-BtcWorkerRecoveryDecision $wrapped $null @{pid=42;phase='running'} $now $end) -ne 'audit'){throw 'Potential orphan child duplicated'}
if((Get-BtcWorkerRecoveryDecision $wrapped $null $null $now $end) -ne 'audit'){throw 'Missing wrapper health accepted'}
if((Get-BtcWorkerRecoveryDecision $wrapped $null @{pid=42;phase='complete'} $now $end) -ne 'restore'){throw 'Clean completed wrapper not restored'}
$tokens=$null;$errors=$null
foreach($file in @('start-paper-watch.ps1','start-flow-collector.ps1','watch-btc-collection-continuity.ps1','btc-recovery-policy.ps1','watch-btc-worker-recovery.ps1','start-btc-collection-support.ps1')){
 [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot "../scripts/$file"),[ref]$tokens,[ref]$errors) | Out-Null
 if($errors.Count){throw ($errors | Out-String)}
}
Write-Output 'Recovery policy: active reuse, absent restore, permanent failure audit, expiry and launcher parsing passed'
