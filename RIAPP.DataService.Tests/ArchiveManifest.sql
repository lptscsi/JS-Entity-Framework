SET search_path = "entity-data","entity-schema";
WITH shared AS (
    SELECT record_id FROM "store-current" WHERE entity_id=3 AND attributes->> (
        SELECT fields->2->>'fieldId' FROM "entity-version" WHERE entity_id=3 AND revision=1
    )='D-2027-002' AND generation=1 AND NOT deleted
)
SELECT jsonb_build_object(
    'profile', :'profile', 'seedVersion', 1,
    'records', (SELECT count(*) FROM store),
    'links', (SELECT count(*) FROM "record-link" WHERE NOT deleted),
    'memberships', (SELECT count(*) FROM visible_memberships),
    'countsReady', (SELECT ready FROM collection_state),
    'eventsReady', (SELECT ready FROM endpoint_progress),
    'scenarios', jsonb_build_object('case','A-01','reference','D-2027-002',
        'contractId',(SELECT record_id FROM shared),
        'parents',(SELECT jsonb_agg(source_id ORDER BY source_id) FROM "record-link"
            WHERE link_id=2 AND target_id=(SELECT record_id FROM shared) AND NOT deleted),
        'forward',(SELECT relation FROM "entity-link" WHERE id=2),
        'inverse',(SELECT inverse_relation FROM "entity-link" WHERE id=2))
);
