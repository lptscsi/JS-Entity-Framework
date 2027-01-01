# Opt-in fixture for a fresh local Docker archive. Run from repository root.
param([Parameter(Mandatory)][string]$Database, [ValidatePattern("^[a-zA-Z0-9_-]+$")][string]$Container="postgres")
if ($Database -cnotmatch '^jriapp_archive_scale_[0-9]+$') { throw 'Expected a disposable jriapp_archive_scale_<number> database' }
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
foreach ($file in 'create-archive.sql','seed-archive.sql') {
    Get-Content -Encoding UTF8 -Raw "DOCS/postgresql/$file" | docker exec -i $Container psql -q -U nsm -v ON_ERROR_STOP=1 -d $Database
    if ($LASTEXITCODE) {throw 'Use an empty database'}
}
@'
CREATE FUNCTION pg_temp.fixture(i integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT ('01900000-0000-7000-8000-' || lpad(i::text,12,'0'))::uuid
$$;
DO $$
DECLARE
    start_id int;
    title text;
    ref text;
BEGIN
    SELECT fields->1->>'fieldId',fields->2->>'fieldId' INTO title,ref FROM "entity-schema"."entity-version" WHERE entity_id=3;
    FOR start_id IN 73..1000000 BY 10000 LOOP
        INSERT INTO "entity-data".store(entity_id,id) SELECT 3,pg_temp.fixture(i) FROM generate_series(start_id,least(start_id+9999,1000000)) i;
        WITH added AS (
          INSERT INTO "entity-data"."store-version"(entity_id,record_id,revision,schema_revision,attributes,document_id,operation)
          SELECT 3,pg_temp.fixture(i),1,1,jsonb_build_object(title,'Договор '||(i%1000),ref,CASE WHEN i%100<>0 THEN 'D-'||i END),
            md5(i::text)::uuid,'Create' FROM generate_series(start_id,least(start_id+9999,1000000)) i RETURNING *
        )
        INSERT INTO "entity-data"."store-current"(entity_id,generation,record_id,revision,schema_revision,published,attributes,document_id,deleted,label,searchable)
          SELECT 3,1,record_id,1,1,1,attributes,document_id,false,attributes->>title,lower(concat_ws(' ',attributes->>title,attributes->>ref)) FROM added;
        COMMIT;
    END LOOP;
    FOR start_id IN 0..4999874 BY 10000 LOOP
        INSERT INTO "entity-data"."record-link"(link_id,source_type,source_id,target_type,target_id)
        SELECT 2,2,pg_temp.fixture(7+i/999928),3,pg_temp.fixture(73+i%999928) FROM generate_series(start_id,least(start_id+9999,4999874)) i;
        COMMIT;
    END LOOP;
END $$;
ANALYZE "entity-data".store;
ANALYZE "entity-data"."store-version";
ANALYZE "entity-data"."store-current";
ANALYZE "entity-data"."record-link";
ANALYZE "entity-data"."edge-version";
SELECT count(*) FROM "entity-data".store;
SELECT count(*) FROM "entity-data"."record-link";
'@ | docker exec -i $Container psql -q -U nsm -v ON_ERROR_STOP=1 -d $Database
if ($LASTEXITCODE) {throw 'Fixture failed'}
