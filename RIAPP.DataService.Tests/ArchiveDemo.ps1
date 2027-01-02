[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Database,
    [ValidateSet('Plan','Initialize','Reset','Verify','Materialize','Orphans')][string]$Action='Plan',
    [string]$ConfirmDatabase,
    [ValidateSet('Small','Business','Large','Stress',IgnoreCase=$false)][string]$Profile='Small'
)
$ErrorActionPreference='Stop'
if ((Get-Location).Path -ne (Split-Path $PSScriptRoot)) { throw 'Run from the repository root' }
$OutputEncoding=[Text.UTF8Encoding]::new($false)
if ($Database -cnotmatch '\Ajriapp_archive_demo_[0-9]+\z' -or $Database.Length -gt 63) {
    throw 'Expected a local jriapp_archive_demo_<digits> database name only'
}
$write = $Action -in 'Initialize','Reset'
if (($write -or $Action -eq 'Materialize') -and $Database -cne $ConfirmDatabase) { throw 'Confirm the exact database name with -ConfirmDatabase' }
if ($env:DOCKER_HOST -or $env:DOCKER_CONTEXT) { throw 'Remove Docker connection overrides first' }
$endpoint=docker context inspect --format '{{.Endpoints.docker.Host}}'
if ($LASTEXITCODE -or $endpoint -notmatch '^(npipe:////\./pipe/docker(DesktopLinuxEngine|_engine)|unix:///var/run/docker.sock)$') {
    throw 'Local Docker required'
}
$container=docker --host $endpoint inspect --format '{{.Id}}' postgres
if ($LASTEXITCODE -or $container -notmatch '^[a-f0-9]{64}$') { throw 'Local postgres container required' }
function Invoke-ArchiveSql([string]$Sql) {
    $Sql | docker --host $endpoint exec -i $container psql -XqAt -h 127.0.0.1 -U nsm -d $Database -v ON_ERROR_STOP=1 -v target=$Database -v profile=$Profile
    if ($LASTEXITCODE) { throw 'Fixture command failed. Stop the fixture API and worker before recovery.' }
}
$check=@'
SET client_min_messages=warning;
SET lock_timeout='3s';
SELECT 1 / (current_database()=:'target' AND inet_server_addr()='127.0.0.1' AND inet_server_port()=5432)::int AS local_target \gset
'@
if ($Action -eq 'Plan') {
    Invoke-ArchiveSql ($check + [Environment]::NewLine + @'
SELECT current_database(), system_identifier, to_regclass('public.archive_fixture'),
 (SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid())
 FROM pg_control_system();
'@)
    "Plan only. $Profile on $Database. Stop its host and worker before Initialize or Reset."
    return
}
$ownership=@'
SELECT 1 / EXISTS(SELECT FROM public.archive_fixture f,pg_control_system() s
 WHERE f.target=current_database() AND f.server_id=s.system_identifier AND
 f.db_oid=(SELECT oid FROM pg_database WHERE datname=current_database()))::int AS owned \gset
'@
$manifest=Get-Content -Raw "$PSScriptRoot/ArchiveManifest.sql"
$parent=Join-Path $PWD "Application/App_Data/Archive/$Database"
function Assert-FixtureDirectory([string]$Path) {
    $item=[IO.DirectoryInfo]::new($Path)
    while ($item) {
        if ($item.LinkTarget -or ($item.Exists -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint))) {
            throw 'Linked fixture directory'
        }
        $item=$item.Parent
    }
}
Assert-FixtureDirectory $parent
if ($Action -ne 'Initialize') {
    $oldRun=[guid](Invoke-ArchiveSql ($check+[Environment]::NewLine+$ownership+[Environment]::NewLine+'SELECT run_id FROM public.archive_fixture;'))
    $previous=Join-Path $parent $oldRun
    Assert-FixtureDirectory $previous
    if ((Test-Path -LiteralPath $parent) -and !(Test-Path -LiteralPath $previous)) {
        $ready=Invoke-ArchiveSql 'SELECT ready FROM public.archive_fixture;'
        if ($ready -eq 't' -or $Action -ne 'Reset') { throw 'Missing matching fixture root' }
    }
} elseif (Test-Path -LiteralPath $parent) {
    throw 'Existing file root does not belong to this initialization'
}
$records,$links=switch ($Profile) {
    Small {72;125}
    Business {5000;20000}
    Large {100000;500000}
    Stress {1000000;5000000}
}
$parts=@($check,"\set records $records","\set links $links")
if ($write) {
    $parts+=@'
SELECT pg_try_advisory_lock(810027) AS locked \gset
SELECT 1 / (:'locked'::boolean AND NOT EXISTS(SELECT FROM pg_stat_activity
 WHERE datname=current_database() AND pid<>pg_backend_pid()))::int AS exclusive_access \gset
BEGIN;
'@
    if ($Action -eq 'Initialize') {
        $parts+=@'
SELECT 1 / (to_regnamespace('"entity-data"') IS NULL AND to_regnamespace('"entity-schema"') IS NULL)::int AS empty_archive \gset
CREATE TABLE public.archive_fixture(target text PRIMARY KEY, server_id bigint, db_oid oid, profile text, run_id uuid, ready boolean);
INSERT INTO public.archive_fixture(target,server_id,db_oid)
 SELECT current_database(),system_identifier,oid FROM pg_control_system(),pg_database WHERE datname=current_database();
'@
    } else {
        $parts+=$ownership
        # Reject the entire drop if PostgreSQL would cascade into another schema.
        $parts+=@'
CREATE FUNCTION public.guard_archive_drop() RETURNS event_trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (SELECT FROM pg_event_trigger_dropped_objects() WHERE
   coalesce(schema_name,address_names[1],'')
   NOT IN ('entity-data','entity-schema','pg_toast')) THEN
   RAISE EXCEPTION 'External dependency on archive';
 END IF;
END $$;
CREATE EVENT TRIGGER archive_drop_guard ON sql_drop EXECUTE FUNCTION public.guard_archive_drop();
DROP SCHEMA IF EXISTS "entity-data","entity-schema" CASCADE;
DROP EVENT TRIGGER archive_drop_guard;
DROP FUNCTION public.guard_archive_drop();
'@
    }
    $parts+=@'
UPDATE public.archive_fixture SET ready=false,run_id=gen_random_uuid(),profile=:'profile';
COMMIT;
'@
    foreach ($phase in 'create','seed') {
        $parts+=Get-Content -Raw "$PSScriptRoot/../DOCS/postgresql/$phase-archive.sql"
    }
    if ($Profile -ne 'Small') {
        $parts+="SET archive.collections='false';"
        $parts+=Get-Content -Raw "$PSScriptRoot/ArchiveGenerate.sql"
    }
} else {
    $parts+=$ownership
    $parts+="SELECT 1 / (ready AND profile=:'profile')::int AS initialized FROM public.archive_fixture \gset"
}
if ($write -or $Action -in 'Verify','Materialize','Orphans') {
    $parts+='SELECT run_id FROM public.archive_fixture;'
    $result=Invoke-ArchiveSql ($parts -join [Environment]::NewLine)
    $currentRun=[guid](@($result)[-1])
    $env:JRIAPP_FIXTURE_RUN=$currentRun
    try {
        $env:JRIAPP_FIXTURE_CONNECTION=(Get-Content -Raw "$PSScriptRoot/../Application/appsettings.json" | ConvertFrom-Json).ConnectionStrings.DBConnectionStringADW
        if ($write -and $Profile -eq 'Business') {
            dotnet run --project "$PSScriptRoot/../ArchiveFixture" -c Release -- $Database
            if ($LASTEXITCODE) { throw 'Business scenario failed' }
        }
        $command=if ($write) {'Materialize'} else {$Action}
        dotnet run --project "$PSScriptRoot/../ArchiveFixture" -c Release -- $Database $command
        if ($LASTEXITCODE) { throw 'Document check failed' }
        if ($Action -in 'Materialize','Orphans') { return }
    } finally {
        $env:JRIAPP_FIXTURE_CONNECTION=$null
        $env:JRIAPP_FIXTURE_RUN=$null
    }
    $parts=@($check,$ownership,"\set records $records","\set links $links", "SELECT 1 / (run_id='$currentRun')::int AS same_run FROM public.archive_fixture \gset")
}
$parts+=$manifest
$parts+=@'
SELECT 1 / ((SELECT count(*) FROM store)=:records AND
 (SELECT count(*) FROM "record-link" WHERE NOT deleted)=:links AND
 (SELECT count(*) FROM visible_memberships)=2*:links-CASE WHEN :'profile'='Business' THEN 2 ELSE 0 END AND
 (SELECT count(DISTINCT id) FROM store WHERE substr(id::text,15,1)='7' AND substr(id::text,20,1) IN ('8','9','a','b'))=:records AND
 NOT EXISTS (SELECT FROM store s LEFT JOIN "store-version" v ON (s.entity_id,s.id)=(v.entity_id,v.record_id) WHERE v.record_id IS NULL) AND
 NOT EXISTS (SELECT FROM "record-link" l LEFT JOIN "edge-version" v ON (l.id,l.revision)=(v.edge_id,v.revision) WHERE v.edge_id IS NULL) AND
 NOT EXISTS (SELECT FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
    WHERE c.relnamespace='"entity-data"'::regnamespace AND t.tgenabled='D') AND
 (SELECT ready FROM collection_state) AND (SELECT ready FROM endpoint_progress))::int AS verified \gset
'@
if ($write) { $parts+='UPDATE public.archive_fixture SET ready=true;' }
Invoke-ArchiveSql ($parts -join [Environment]::NewLine)
