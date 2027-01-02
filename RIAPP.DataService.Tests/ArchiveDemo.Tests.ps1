param([Parameter(Mandatory)][ValidatePattern('^jriapp_archive_demo_[0-9]+$')][string]$Database)
$ErrorActionPreference='Stop'
$script="$PSScriptRoot/ArchiveDemo.ps1"
function Assert-Refused($Name,$Confirmation) {
    try { & $script -Database $Name -ConfirmDatabase $Confirmation -Action Reset }
    catch { Write-Host $_.Exception.Message; return }
    throw "Accepted unsafe reset of $Name"
}
foreach ($name in 'jriapp-demo-db','jriapp_archive_worker_1','unknown',"Host=remote;Database=$Database","$Database;Host=remote") {
    Assert-Refused $name $name
}
Assert-Refused $Database 'wrong'
