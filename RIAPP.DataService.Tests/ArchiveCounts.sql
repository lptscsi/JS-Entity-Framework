-- Run against an isolated -Collections -Small fixture. Roll back all mutations.
BEGIN;
SET LOCAL search_path="entity-data","entity-schema",public;
CREATE FUNCTION pg_temp.check_counts() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF NOT (SELECT ready FROM collection_state) OR EXISTS (
   SELECT FROM (SELECT link_id,incoming,parent,count(*) n FROM visible_memberships GROUP BY 1,2,3) a
   FULL JOIN (SELECT link_id,incoming,parent,total FROM branch_count JOIN collection_state USING(epoch)
              WHERE total>0) b USING(link_id,incoming,parent)
   WHERE n IS DISTINCT FROM total
 ) THEN RAISE EXCEPTION 'Stale counts'; END IF;
END $$;
DO $$
DECLARE edge integer; old_parent uuid; new_parent uuid;
BEGIN
 WHILE count_batch() LOOP END LOOP;
 PERFORM pg_temp.check_counts();
 SELECT id,source_id INTO edge,old_parent FROM "record-link" WHERE link_id=2 AND NOT deleted ORDER BY id LIMIT 1;
 SELECT record_id INTO new_parent FROM "store-current" WHERE entity_id=2 ORDER BY record_id OFFSET 2 LIMIT 1;
 PERFORM reset_counts();
 PERFORM count_batch();
 IF (SELECT ready FROM collection_state) THEN RAISE EXCEPTION 'Partial counts exposed'; END IF;
 UPDATE "record-link" SET source_id=new_parent,revision=revision+1 WHERE id=edge;
 WHILE count_batch() LOOP END LOOP;
 PERFORM pg_temp.check_counts();
 BEGIN
   INSERT INTO "record-link"(link_id,source_type,source_id,target_type,target_id)
     SELECT link_id,source_type,source_id,target_type,target_id FROM "record-link" WHERE id=edge;
   RAISE EXCEPTION 'Duplicate allowed';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 UPDATE "record-link" SET source_id=old_parent,revision=revision+1 WHERE id=edge;
 PERFORM pg_temp.check_counts();
 UPDATE "record-link" SET deleted=true,revision=revision+1 WHERE id=edge;
 PERFORM pg_temp.check_counts();
 UPDATE "store-current" SET deleted=true WHERE record_id=old_parent;
 IF (SELECT ready FROM collection_state) THEN RAISE EXCEPTION 'Exposed stale count'; END IF;
 WHILE count_batch() LOOP END LOOP;
 PERFORM pg_temp.check_counts();
 UPDATE "store-current" SET deleted=false WHERE record_id=old_parent;
 WHILE count_batch() LOOP END LOOP;
 PERFORM pg_temp.check_counts();
 UPDATE branch_count SET total=total+1 WHERE parent=old_parent;
 IF reconcile_counts() THEN RAISE EXCEPTION 'Count drift missed'; END IF;
 WHILE count_batch() LOOP END LOOP;
 PERFORM pg_temp.check_counts();
END $$;
ROLLBACK;
