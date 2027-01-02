SET search_path="entity-data","entity-schema",public;
EXPLAIN (ANALYZE,BUFFERS) SELECT change_id FROM endpoint_event WHERE navigation_id=1 AND kind=2
 AND record_id='01900000-0000-7000-8000-000000000008' AND change_id<80 ORDER BY change_id DESC LIMIT 21;
EXPLAIN (ANALYZE,BUFFERS) SELECT e.edge_id FROM "edge-version" e
 WHERE navigation_id=1 AND source_type=2 AND source_id='01900000-0000-7000-8000-000000000008'
 AND edge_id>1900000 AND change_id<=500 AND operation<>'Delete'
 AND NOT EXISTS (SELECT FROM "edge-version" later WHERE later.edge_id=e.edge_id AND later.revision=e.revision+1
                 AND later.change_id<=500) ORDER BY edge_id LIMIT 50;
SELECT fields->2->>'fieldId' AS ref FROM "entity-version" WHERE entity_id=3 AND revision=1 \gset
EXPLAIN (ANALYZE,BUFFERS) SELECT c.record_id FROM "store-current" c
 WHERE entity_id=3 AND generation=1 AND NOT deleted AND status<>'Correction' AND lower(attributes->>:'ref')='missing'
 AND EXISTS(SELECT FROM "record-link" l WHERE link_id=2 AND NOT l.deleted
            AND source_id='01900000-0000-7000-8000-000000000007' AND l.target_id=c.record_id)
 ORDER BY record_id LIMIT 51;
BEGIN;
EXPLAIN (ANALYZE,BUFFERS) UPDATE "record-link" SET revision=revision+1, deleted=true
 WHERE link_id=2 AND source_id='01900000-0000-7000-8000-000000000007'
 AND target_id='01900000-0000-7000-8000-000000000073' AND NOT deleted;
ROLLBACK;
