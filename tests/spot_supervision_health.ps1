$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/spot-supervision-health.ps1')
$now=[datetime]::Parse('2026-10-31T12:00:00Z').ToUniversalTime()
$runtime=[pscustomobject]@{pid=123;startedAt='2026-10-31T10:00:00Z'}
$feed=[pscustomobject]@{pid=123;connected=$true;lastMessageAt='2026-10-31T11:59:59Z'}
if((Get-SpotFeedHealth $feed $runtime $now).phase -ne 'monitoring'){throw 'Healthy feed rejected'}
$feed.connected=$false;$feed.lastMessageAt='2026-10-31T11:00:00Z'
$health=Get-SpotFeedHealth $feed $runtime $now
if($health.phase -ne 'degraded' -or !$health.attentionRequired){throw 'Stale feed must degrade, not terminate supervisor'}
$feed.connected=$true;$feed.lastMessageAt='2026-10-31T12:01:00Z'
if(!(Get-SpotFeedHealth $feed $runtime $now).attentionRequired){throw 'Future-clock feed accepted'}
$feed.lastMessageAt='2026-10-31T11:59:59Z';$feed.pid=321
if((Get-SpotFeedHealth $feed $runtime $now).phase -ne 'degraded'){throw 'Wrong process feed accepted'}
Write-Output 'Spot supervisor health: healthy, stale, reconnect, clock and identity cases passed'
