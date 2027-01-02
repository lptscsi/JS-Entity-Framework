-- Run with psql against either freshly generated scale fixture.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SELECT fields->2->>'fieldId' AS ref FROM "entity-schema"."entity-version"
WHERE entity_id=3 AND revision=1 \gset
EXPLAIN (ANALYZE, BUFFERS)
SELECT record_id,revision,attributes FROM "entity-data"."store-current"
WHERE entity_id=3 AND generation=1 AND NOT deleted AND status<>'Correction'
  AND lower(attributes->>:'ref')=lower('D-501')
ORDER BY record_id LIMIT 51;
EXPLAIN (ANALYZE, BUFFERS)
SELECT record_id,revision,attributes FROM "entity-data"."store-current"
WHERE entity_id=3 AND generation=1 AND NOT deleted AND status<>'Correction'
  AND record_id > '01900000-0000-7000-8000-000000009000'
ORDER BY record_id LIMIT 51;
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.record_id,p.revision FROM "entity-data"."store-current" p
WHERE p.entity_id=3 AND p.generation=1 AND NOT p.deleted AND p.status<>'Correction'
  AND EXISTS (SELECT FROM "entity-data"."record-link" l WHERE l.link_id=2 AND NOT l.deleted
    AND l.source_id='01900000-0000-7000-8000-000000000007' AND l.target_id=p.record_id)
ORDER BY p.record_id LIMIT 51;
EXPLAIN (ANALYZE, BUFFERS)
SELECT count(*) FROM "entity-data"."store-current"
WHERE entity_id=3 AND generation=1 AND NOT deleted AND status<>'Correction';
ROLLBACK;
