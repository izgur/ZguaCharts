function Assert-ResearchObserverRestartAllowed([string]$Directory) {
    function Get-ObserverEvidenceHash([string]$Path) {
        $algorithm=[Security.Cryptography.SHA256]::Create()
        $stream=$null
        try {
            $stream=[IO.File]::OpenRead($Path)
            return [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-','').ToLowerInvariant()
        } finally {if($stream){$stream.Dispose()};$algorithm.Dispose()}
    }
    $file=Join-Path $Directory 'observer-disposition.json'
    if(!(Test-Path -LiteralPath $file)){return}
    $record=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
    if($record.symbol -ne 'BTCUSDT' -or $record.paperOnly -ne $true){throw 'Invalid observer disposition scope; audit required'}
    $development=Get-ObserverEvidenceHash (Join-Path $Directory 'development.json')
    $observer=Get-ObserverEvidenceHash (Join-Path $Directory 'research-observer.json')
    if($development -ne $record.developmentFileSha256 -or $observer -ne $record.observerFileSha256){throw 'Observer disposition evidence changed; audit required'}
    throw "Observer is $($record.decision); no automatic restart. Preserve candidates and use the separately frozen prospective protocol."
}
