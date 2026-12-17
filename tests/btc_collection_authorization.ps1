$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/btc-collection-authorization.ps1')
$repo=Split-Path -Parent $PSScriptRoot
$end=Get-BtcCollectionEnd $repo ([datetimeoffset]::Parse('2026-11-06T00:00:00Z').UtcDateTime)
if($end -ne [datetimeoffset]::Parse('2026-12-30T23:00:00Z').UtcDateTime){throw 'Wrong cap'}
$rejected=$false
try {Get-BtcCollectionEnd $repo ([datetimeoffset]::Parse('2026-12-31T00:00:00Z').UtcDateTime) | Out-Null} catch {$rejected=$true}
if(!$rejected){throw 'Expired authorization accepted'}
$tokens=$null;$errors=$null
foreach($file in @('start-btc-collection-support.ps1','watch-btc-collection-continuity.ps1','btc-collection-authorization.ps1')){
 [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot "../scripts/$file"),[ref]$tokens,[ref]$errors) | Out-Null
 if($errors.Count){throw ($errors | Out-String)}
}
Write-Output 'Collection authorization expiry and PowerShell parser tests passed'
