$ErrorActionPreference='Stop'
$source=Get-Content -LiteralPath 'scripts/run_btc_perp_pipeline_v3.ps1' -Raw
$start=$source.IndexOf('  $preflightRaw =')
$end=$source.IndexOf('  & python scripts/btc_perp_history_v5.py step',$start)
if($start -lt 0 -or $end -lt $start){throw 'Preflight extraction failed'}
$preflightBlock=[scriptblock]::Create($source.Substring($start,$end-$start))
$script:sleeps=@()
function python { $global:LASTEXITCODE=$script:fixtureExit; return ($script:fixtureState | ConvertTo-Json -Compress) }
function Start-Sleep { param([int]$Milliseconds)
 if($Milliseconds -lt 1 -or $Milliseconds -gt 45000){throw 'Unbounded sleep'}
 $script:sleeps+= $Milliseconds
 Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds $Milliseconds
}
function Check-Case($phase,$offset,$expectWait){
 $script:sleeps=@();$script:fixtureExit=0
 $script:fixtureState=@{phase=$phase;nextAllowedAt=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()/1000.0+$offset}
 & $preflightBlock
 if($expectWait -and $script:sleeps.Count -eq 0){throw 'Expected near-expiry wait'}
 if(-not $expectWait -and $script:sleeps.Count -ne 0){throw 'Unexpected cooldown wait'}
 if($expectWait -and [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()/1000.0 -lt $script:fixtureState.nextAllowedAt){throw 'Returned before cooldown'}
}
Check-Case 'pending' 0.3 $true
Check-Case 'pending' 3600 $false
Check-Case 'pending' -1 $false
Check-Case 'complete' 1 $false
Check-Case 'attention-required' 1 $false
$script:fixtureExit=1;$failed=$false
try{& $preflightBlock}catch{$failed=$true}
if(-not $failed){throw 'Preflight error must stop'}
'Preflight fixtures passed: near expiry, long/expired cooldown, complete/attention, status failure; no workers/network launched.'
