-- Run with ON_ERROR_STOP on the small collections fixture.
BEGIN;
SET LOCAL search_path="entity-data","entity-schema",public;
CREATE FUNCTION pg_temp.check_events() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (
   WITH events AS (
       SELECT navigation_id,source_type kind,source_id record_id,change_id FROM "edge-version"
       UNION SELECT navigation_id,target_type,target_id,change_id FROM "edge-version"
       UNION SELECT p.navigation_id,p.source_type,p.source_id,s.change_id FROM "edge-version" p
             JOIN "edge-version" s ON s.edge_id=p.edge_id AND s.revision=p.revision+1
       UNION SELECT p.navigation_id,p.target_type,p.target_id,s.change_id FROM "edge-version" p
             JOIN "edge-version" s ON s.edge_id=p.edge_id AND s.revision=p.revision+1
   )
   SELECT FROM events a FULL JOIN endpoint_event b USING(navigation_id,kind,record_id,change_id)
   WHERE a.kind IS NULL OR b.kind IS NULL
 ) THEN RAISE EXCEPTION 'Endpoint replay mismatch'; END IF;
END $$;
SELECT pg_temp.check_events();
UPDATE endpoint_progress SET ready=false, checkpoint=0;
DELETE FROM endpoint_event;
SELECT event_batch();
UPDATE "record-link" SET revision=revision+1, deleted=true
 WHERE id=(SELECT min(id) FROM "record-link" WHERE NOT deleted);
DO $$
BEGIN
 WHILE event_batch() LOOP END LOOP;
 PERFORM pg_temp.check_events();
 UPDATE endpoint_progress SET ready=false, checkpoint=0;
 WHILE event_batch() LOOP END LOOP;
 PERFORM pg_temp.check_events();
END $$;
ROLLBACK;
