param([string]$Dataset = "reports/research-campaigns/btc15m-priceaction-v2")
$ErrorActionPreference = "Stop"
& (Join-Path $PSScriptRoot "start-btc15m-research.ps1") -Dataset $Dataset
