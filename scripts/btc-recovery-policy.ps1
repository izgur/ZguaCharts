function Get-BtcWorkerRecoveryDecision($Runtime,$Process,$Health,[datetime]$Now,[datetime]$End) {
    if($Now -ge $End){return 'expired'}
    if($Runtime -and $Process -and $Process.Path -eq $Runtime.nodePath -and $Process.StartTime.ToUniversalTime().Ticks -eq ([datetime]$Runtime.startedAt).ToUniversalTime().Ticks){return 'reuse'}
    if($Runtime -and $Runtime.boundedWrapper -and (!$Health -or $Health.pid -ne $Runtime.pid -or $Health.phase -in @('running','deadline-stopping'))){return 'audit'}
    if($Health -and ($Health.permanentError -or $Health.attentionRequired -or $Health.continueWatching -eq $false)){return 'audit'}
    return 'restore'
}
