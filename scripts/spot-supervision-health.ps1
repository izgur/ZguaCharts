function Get-SpotFeedHealth($Feed,$Runtime,[datetime]$Now) {
    $started=[datetimeoffset]::Parse($Runtime.startedAt).UtcDateTime
    $matches=$Feed -and $Feed.pid -eq $Runtime.pid
    $last=if($matches -and $Feed.lastMessageAt){[datetimeoffset]::Parse($Feed.lastMessageAt).UtcDateTime}else{$started}
    $age=($Now-$last).TotalSeconds
    $fresh=$matches -and $Feed.connected -and $age -ge -10 -and $age -le 180
    [ordered]@{phase=$(if($fresh){'monitoring'}else{'degraded'});connected=($matches -and $Feed.connected);lastDataAgeSeconds=[math]::Round($age,1);attentionRequired=($age -gt 180 -or $age -lt -10);warning=$(if($fresh){$null}else{'Public feed has no fresh connected data; collector reconnects while supervisor remains active'})}
}
