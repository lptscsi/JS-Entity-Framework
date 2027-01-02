# Opt-in fixture for a fresh local Docker archive. Run from repository root.
param([Parameter(Mandatory)][string]$Database, [ValidatePattern("^[a-zA-Z0-9_-]+$")][string]$Container="postgres",
      [switch]$Small, [switch]$Collections)
$records = if ($Small) { 10000 } else { 1000000 }
if ($Database -cnotmatch '^jriapp_archive_scale_[0-9]+$') { throw 'Expected a disposable jriapp_archive_scale_<number> database' }
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
foreach ($file in 'create-archive.sql','seed-archive.sql') {
    $scriptText = Get-Content -Encoding UTF8 -Raw "DOCS/postgresql/$file"
    $scriptText | docker exec -i $Container psql -q -U nsm -v ON_ERROR_STOP=1 -d $Database
    if ($LASTEXITCODE) {throw 'Use an empty database'}
}
$sql = Get-Content -Raw "$PSScriptRoot/ArchiveGenerate.sql"
$sql = "SET archive.collections = '$($Collections.IsPresent)';" + $sql
$sql | docker exec -i $Container psql -q -U nsm -v ON_ERROR_STOP=1 -v records=$records -v links=$(5*$records) -d $Database
if ($LASTEXITCODE) {throw 'Fixture failed'}
