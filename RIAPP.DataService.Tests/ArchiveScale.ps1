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
$sql = @'
SELECT set_config('archive.fixture_size', :'records', false);
-- Build derived data in batches on this disposable fixture. Keep snapshot triggers active.
SELECT "entity-data".reset_counts();
UPDATE "entity-data".endpoint_progress SET ready=false, checkpoint=0;
ALTER TABLE "entity-data"."record-link" DISABLE TRIGGER update_counts;
ALTER TABLE "entity-data"."edge-version" DISABLE TRIGGER log_endpoint;
CREATE FUNCTION pg_temp.fixture(i integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT ('01900000-0000-7000-8000-' || lpad(i::text,12,'0'))::uuid
$$;
DO $$
DECLARE
    records integer := current_setting('archive.fixture_size')::integer;
    last_link integer := 5 * records - 126;
    start_id int;
    title text;
    ref text;
BEGIN
    SELECT fields->1->>'fieldId',fields->2->>'fieldId' INTO title,ref FROM "entity-schema"."entity-version" WHERE entity_id=3;
    FOR start_id IN 73..records BY 10000 LOOP
        INSERT INTO "entity-data".store(entity_id,id) SELECT 3,pg_temp.fixture(i) FROM generate_series(start_id,least(start_id+9999,records)) i;
        WITH added AS (
          INSERT INTO "entity-data"."store-version"(entity_id,record_id,revision,schema_revision,attributes,document_id,operation)
          SELECT 3,pg_temp.fixture(i),1,1,jsonb_build_object(title,'Договор '||(i%1000),ref,CASE WHEN i%100<>0 THEN 'D-'||i END),
            md5(i::text)::uuid,'Create' FROM generate_series(start_id,least(start_id+9999,records)) i RETURNING *
        )
        INSERT INTO "entity-data"."store-current"(entity_id,generation,record_id,revision,schema_revision,published,attributes,document_id,deleted,label,searchable)
          SELECT 3,1,record_id,1,1,1,attributes,document_id,false,attributes->>title,lower(concat_ws(' ',attributes->>title,attributes->>ref)) FROM added;
        COMMIT;
    END LOOP;
    IF current_setting('archive.collections')::boolean THEN
        ANALYZE "entity-data".store;
        -- Avoid caching sequential foreign-key checks while record-link still has only seed rows.
        SET enable_seqscan = off;
        UPDATE "entity-data"."record-link" SET deleted=true, revision=revision+1 WHERE link_id=2;
        COMMIT;
        FOR start_id IN 73..records BY 10000 LOOP
            INSERT INTO "entity-data"."record-link"(link_id,source_type,source_id,target_type,target_id)
            SELECT 2,2,pg_temp.fixture(parent),3,pg_temp.fixture(i)
            FROM (VALUES (7,least(records-72,100000)),(8,records-72),(9,0),(10,1),
                         (11,50),(12,51),(13,100),(14,101)) sizes(parent,n)
            CROSS JOIN LATERAL generate_series(start_id,least(start_id+9999,n+72)) i;
            INSERT INTO "entity-data"."record-link"(link_id,source_type,source_id,target_type,target_id)
            SELECT 3,3,pg_temp.fixture(i),1,pg_temp.fixture(1)
            FROM generate_series(start_id,least(start_id+9999,records)) i;
            COMMIT;
        END LOOP;
        FOR k IN 1..40 LOOP
            UPDATE "entity-data"."record-link" SET source_id=pg_temp.fixture(14-k%2),revision=revision+1
            WHERE link_id=2 AND target_id=pg_temp.fixture(173) AND NOT deleted
              AND source_id=pg_temp.fixture(13+k%2);
            IF NOT FOUND THEN RAISE EXCEPTION 'Missing move'; END IF;
            COMMIT;
        END LOOP;
        RETURN;
    END IF;
    FOR start_id IN 0..last_link BY 10000 LOOP
        INSERT INTO "entity-data"."record-link"(link_id,source_type,source_id,target_type,target_id)
        SELECT 2,2,pg_temp.fixture(7+i/(records-72)),3,pg_temp.fixture(73+i%(records-72)) FROM generate_series(start_id,least(start_id+9999,last_link)) i;
        COMMIT;
    END LOOP;
    IF (SELECT count(*) FROM "entity-data".store) <> records OR
       (SELECT count(*) FROM "entity-data"."record-link") <> 5 * records OR
       (SELECT count(*) FROM "entity-data"."record-link" l
          JOIN "entity-data".store s ON (s.entity_id,s.id)=(l.source_type,l.source_id)
          JOIN "entity-data".store t ON (t.entity_id,t.id)=(l.target_type,l.target_id)) <> 5 * records THEN
        RAISE EXCEPTION 'Unexpected record count, link count or missing endpoints';
    END IF;
END $$;
ALTER TABLE "entity-data"."record-link" ENABLE TRIGGER update_counts;
ALTER TABLE "entity-data"."edge-version" ENABLE TRIGGER log_endpoint;
ANALYZE "entity-data".store;
ANALYZE "entity-data"."store-version";
ANALYZE "entity-data"."store-current";
ANALYZE "entity-data"."record-link";
ANALYZE "entity-data"."edge-version";
DO $$
BEGIN
    WHILE "entity-data".count_batch() LOOP COMMIT; END LOOP;
    WHILE "entity-data".event_batch() LOOP COMMIT; END LOOP;
END $$;
SELECT count(*) FROM "entity-data".store;
SELECT count(*) FROM "entity-data"."record-link";
'@
$sql = "SET archive.collections = '$($Collections.IsPresent)';" + $sql
$sql | docker exec -i $Container psql -q -U nsm -v ON_ERROR_STOP=1 -v records=$records -d $Database
if ($LASTEXITCODE) {throw 'Fixture failed'}
