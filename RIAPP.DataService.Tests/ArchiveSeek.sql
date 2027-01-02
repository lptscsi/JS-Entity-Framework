SET search_path="entity-data","entity-schema",public;
PREPARE branch(uuid,uuid) AS SELECT p.record_id FROM "store-current" p
 WHERE entity_id=3 AND generation=1 AND NOT deleted AND status<>'Correction' AND p.record_id<$2
 AND EXISTS (SELECT FROM "record-link" e WHERE e.link_id=2 AND NOT e.deleted AND e.source_id=$1 AND e.target_id=p.record_id)
 ORDER BY p.record_id DESC LIMIT 51;
EXPLAIN (ANALYZE,BUFFERS) EXECUTE branch('01900000-0000-7000-8000-000000000007','ffffffff-ffff-7fff-bfff-ffffffffffff');
EXPLAIN (ANALYZE,BUFFERS) EXECUTE branch('01900000-0000-7000-8000-000000000007','01900000-0000-7000-8000-000000090000');
EXPLAIN (ANALYZE,BUFFERS) EXECUTE branch('01900000-0000-7000-8000-000000000010','ffffffff-ffff-7fff-bfff-ffffffffffff');
PREPARE members(uuid,uuid) AS SELECT e.target_id FROM "record-link" e
 JOIN LATERAL (SELECT record_id FROM "store-current" r WHERE entity_id=3 AND generation=1 AND NOT deleted
 AND status<>'Correction' AND record_id=e.target_id OFFSET 0) c ON true
 WHERE link_id=2 AND NOT e.deleted AND source_id=$1 AND target_id<$2 ORDER BY target_id DESC LIMIT 51;
EXPLAIN (ANALYZE,BUFFERS) EXECUTE members('01900000-0000-7000-8000-000000000007','ffffffff-ffff-7fff-bfff-ffffffffffff');
EXPLAIN (ANALYZE,BUFFERS) EXECUTE members('01900000-0000-7000-8000-000000000007','01900000-0000-7000-8000-000000090000');
EXPLAIN (ANALYZE,BUFFERS) EXECUTE members('01900000-0000-7000-8000-000000000010','ffffffff-ffff-7fff-bfff-ffffffffffff');
