function Get-BtcCollectionEnd([string]$Repo,[datetime]$Now=[datetime]::UtcNow) {
    $a=Get-Content -LiteralPath (Join-Path $Repo 'config/local/btc-research-collection-authorization.json') -Raw | ConvertFrom-Json
    $end=[datetimeoffset]::Parse($a.endsAt).UtcDateTime
    $hard=[datetimeoffset]::Parse('2026-12-30T23:00:00Z').UtcDateTime
    if($a.symbol -ne 'BTCUSDT' -or $a.paperOnly -ne $true -or $a.publicDataOnly -ne $true -or $a.authorizesTrading -ne $false -or $a.authorizesHoldoutEvaluation -ne $false -or $end -gt $hard -or $end -le $Now){throw 'Collection authorization invalid or expired'}
    return $end
}
