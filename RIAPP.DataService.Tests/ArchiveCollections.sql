-- Independent oracle for ArchiveScale.ps1 -Collections, before any browser edits.
SET search_path = "entity-data", "entity-schema", public;
CREATE FUNCTION pg_temp.key(i integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('01900000-0000-7000-8000-' || lpad(i::text,12,'0'))::uuid
$$;
CREATE TEMP VIEW visible AS SELECT source_id,target_id FROM "record-link" l
 JOIN "store-current" c ON (c.entity_id,c.record_id)=(l.target_type,l.target_id)
 JOIN entity e ON e.id=c.entity_id AND e.generation=c.generation
 WHERE link_id=2 AND NOT l.deleted AND NOT c.deleted AND c.status<>'Correction';
DO $$
DECLARE n integer; p integer; sizes integer[];
BEGIN
 SELECT count(*)-72 INTO n FROM store;
 sizes := ARRAY[least(n,100000),n,0,1,50,51,100,101];
 FOR p IN 7..14 LOOP
   IF (SELECT array_agg(target_id ORDER BY target_id) FROM visible WHERE source_id=pg_temp.key(p))
      IS DISTINCT FROM (SELECT array_agg(pg_temp.key(i) ORDER BY i) FROM generate_series(73,sizes[p-6]+72) i)
   THEN RAISE EXCEPTION 'Unexpected branch %',p; END IF;
 END LOOP;
 IF (SELECT array_agg(source_id ORDER BY revision) FROM "edge-version" WHERE link_id=2 AND target_id=pg_temp.key(173)
       AND source_id IN (pg_temp.key(13),pg_temp.key(14))) IS DISTINCT FROM
    (SELECT array_agg(pg_temp.key(14-i%2) ORDER BY i) FROM generate_series(0,40) i)
 THEN RAISE EXCEPTION 'Move sequence mismatch'; END IF;
 RAISE NOTICE 'Verified % and 40 moves',sizes;
END $$;
BEGIN;
UPDATE "store-current" SET issues='[{}]' WHERE entity_id=3 AND record_id=pg_temp.key(73);
UPDATE "store-current" SET deleted=true WHERE entity_id=3 AND record_id=pg_temp.key(74);
DO $$
DECLARE link integer;
BEGIN
 IF (SELECT count(*) FROM visible WHERE source_id=pg_temp.key(11))<>48 THEN
   RAISE EXCEPTION 'Visibility mismatch';
 END IF;
 INSERT INTO "entity-link"(navigation_id,source_id,relation,target_id) VALUES (1,3,'returns',2) RETURNING id INTO link;
 INSERT INTO "record-link"(link_id,source_type,source_id,target_type,target_id) VALUES(link,3,pg_temp.key(75),2,pg_temp.key(11));
END $$;
ROLLBACK;
\set degree 7
EXPLAIN (ANALYZE,BUFFERS) SELECT * FROM visible WHERE source_id=pg_temp.key(:degree) ORDER BY target_id LIMIT 51;
EXPLAIN (ANALYZE,BUFFERS) SELECT * FROM visible WHERE source_id=pg_temp.key(:degree) AND target_id=pg_temp.key(9999);
BEGIN;
EXPLAIN (ANALYZE,BUFFERS) UPDATE "record-link" SET revision=revision+1, deleted=true
 WHERE link_id=2 AND source_id=pg_temp.key(7) AND target_id=pg_temp.key(73) AND NOT deleted;
ROLLBACK;
EXPLAIN (ANALYZE,BUFFERS)
SELECT change_id FROM "store-version" WHERE entity_id=2 AND record_id=pg_temp.key(:degree)
UNION SELECT change_id FROM "edge-version" WHERE navigation_id=1 AND ((source_type=2 AND source_id=pg_temp.key(:degree)) OR (target_type=2 AND target_id=pg_temp.key(:degree)))
UNION SELECT s.change_id FROM "edge-version" p JOIN "edge-version" s ON s.edge_id=p.edge_id AND s.revision=p.revision+1
 WHERE p.navigation_id=1 AND s.navigation_id=1 AND ((p.source_type=2 AND p.source_id=pg_temp.key(:degree)) OR (p.target_type=2 AND p.target_id=pg_temp.key(:degree)))
ORDER BY change_id DESC LIMIT 21;
