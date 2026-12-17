$ErrorActionPreference='Stop'
. "$PSScriptRoot/../scripts/watch-btc-operational-audit.ps1" -Mode Library
$fixtureRoot=Join-Path $PSScriptRoot '../reports/ui-checks'
$null=New-Item -ItemType Directory -Path $fixtureRoot -Force
$temp=Join-Path $fixtureRoot ('btc-ops-fixture-'+[guid]::NewGuid().ToString('N')+'.jsonl')
try {
    $hash='a'*64
    [IO.File]::WriteAllText($temp,('{"symbol":"ETHUSDT","category":"spot","minute":1,"availableAt":2,"recordHash":"'+$hash+'"}')+"`n"+('{"symbol":"BTCUSDT","category":"spot","minute":60000,"availableAt":135000,"recordHash":"'+$hash+'"}')+"`n"+'{"unfinished":')
    $r=Read-AuditReceipt $temp
    if($r.minute -ne 60000 -or $r.originalRecordVerified -ne $false){throw 'Bounded receipt reader failed'}
    $p=Get-Process -Id $PID
    $runtime=@{pid=$PID;executable=$p.Path;startedAt=$p.StartTime.ToUniversalTime().ToString('o')}
    if(!(Get-AuditIdentity $runtime).verified){throw 'Exact identity rejected'}
    $runtime.startedAt=[datetime]::UtcNow.AddDays(-1).ToString('o')
    if((Get-AuditIdentity $runtime).verified){throw 'Reused PID accepted'}
    if((Get-AuditIdentity $null).verified){throw 'Missing runtime accepted'}
    $before=[IO.File]::ReadAllText($temp); $null=Read-AuditReceipt $temp
    if([IO.File]::ReadAllText($temp) -ne $before){throw 'Evidence was changed'}
    Write-Output 'Operational audit PowerShell: identity, receipt tail, unfinished line and read-only fixtures passed'
} finally {Remove-Item -LiteralPath $temp -ErrorAction SilentlyContinue}
