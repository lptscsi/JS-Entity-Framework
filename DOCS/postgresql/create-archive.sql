-- Clean installation. Run seed-archive.sql afterwards for optional demo data.
BEGIN;
CREATE SCHEMA "entity-schema";
CREATE SCHEMA "entity-data";

CREATE TABLE "entity-schema"."entity-type" (
    id integer PRIMARY KEY,
    name text NOT NULL UNIQUE CHECK (name IN ('user','folder','document'))
);
INSERT INTO "entity-schema"."entity-type"(id,name) VALUES (1,'user'), (2,'folder'), (3,'document');

CREATE TABLE "entity-schema".entity (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE CHECK (length(btrim(name)) BETWEEN 1 AND 63),
    entity_type_id integer NOT NULL REFERENCES "entity-schema"."entity-type",
    published_revision integer,
    generation integer NOT NULL DEFAULT 1,
    retired boolean NOT NULL DEFAULT false
);

CREATE TABLE "entity-schema".navigation (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE CHECK (btrim(name) <> ''),
    revision integer NOT NULL DEFAULT 1,
    retired boolean NOT NULL DEFAULT false,
    root_id integer NOT NULL REFERENCES "entity-schema".entity
);

CREATE TABLE "entity-schema"."entity-link" (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    navigation_id integer NOT NULL REFERENCES "entity-schema".navigation,
    source_id integer NOT NULL REFERENCES "entity-schema".entity,
    relation text NOT NULL CHECK (btrim(relation) <> ''),
    inverse_relation text CONSTRAINT valid_inverse_relation CHECK (
        char_length(inverse_relation) BETWEEN 1 AND 128
        AND inverse_relation = btrim(inverse_relation)
        AND inverse_relation !~ '[[:cntrl:]]'
        AND strpos(inverse_relation,chr(8232))=0 AND strpos(inverse_relation,chr(8233))=0),
    target_id integer NOT NULL REFERENCES "entity-schema".entity,
    retired boolean NOT NULL DEFAULT false,
    revision integer NOT NULL DEFAULT 1,
    UNIQUE (id, source_id, target_id)
);

CREATE UNIQUE INDEX active_relationship ON "entity-schema"."entity-link"(navigation_id,source_id,relation,target_id) WHERE NOT retired;

CREATE TABLE "entity-data".store (
    entity_id integer NOT NULL REFERENCES "entity-schema".entity,
    id uuid NOT NULL CHECK ((get_byte(uuid_send(id), 6) >> 4) = 7
        AND (get_byte(uuid_send(id), 8) >> 6) = 2),
    revision integer NOT NULL DEFAULT 1,
    deleted boolean NOT NULL DEFAULT false,
    PRIMARY KEY (entity_id, id)
) PARTITION BY LIST (entity_id);

CREATE FUNCTION "entity-data".create_store_partition(type_id integer)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE format('CREATE TABLE "entity-data".%I PARTITION OF "entity-data".store FOR VALUES IN (%L)',
                   'store_' || type_id, type_id);
END;
$$;

CREATE FUNCTION "entity-data".on_entity_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM "entity-data".create_store_partition(NEW.id);
    EXECUTE format('CREATE TABLE "entity-data".%I PARTITION OF "entity-data"."store-current" FOR VALUES IN (%s)',
                   'current_' || NEW.id, NEW.id);
    RETURN NEW;
END;
$$;

CREATE TRIGGER partition_new_entity AFTER INSERT ON "entity-schema".entity
FOR EACH ROW EXECUTE FUNCTION "entity-data".on_entity_insert();

-- Composite keys enforce both endpoint types, including for self-relations.
CREATE TABLE "entity-data"."record-link" (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    link_id integer NOT NULL,
    source_type integer NOT NULL,
    target_type integer NOT NULL,
    source_id uuid NOT NULL,
    target_id uuid NOT NULL,
    FOREIGN KEY (link_id, source_type, target_type) REFERENCES "entity-schema"."entity-link"(id, source_id, target_id),
    FOREIGN KEY (source_id, source_type) REFERENCES "entity-data".store(id, entity_id),
    FOREIGN KEY (target_id, target_type) REFERENCES "entity-data".store(id, entity_id),
    deleted boolean NOT NULL DEFAULT false,
    revision integer NOT NULL DEFAULT 1
);

CREATE UNIQUE INDEX active_edge ON "entity-data"."record-link"(link_id,source_id,target_id) WHERE NOT deleted;

-- One transaction owns one ordered change ID, allocated only on the first snapshot.
CREATE TABLE "entity-data".changes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    actor text NOT NULL,
    reason text
);

CREATE FUNCTION "entity-data".change_id() RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
    value bigint := nullif(current_setting('archive.change_id',true),'')::bigint;
BEGIN
    IF value IS NULL THEN
        PERFORM pg_advisory_xact_lock(20270101);
        INSERT INTO "entity-data".changes(actor,reason)
        VALUES (coalesce(nullif(current_setting('archive.actor',true),''),current_user),
                nullif(current_setting('archive.reason',true),''))
        RETURNING id INTO value;
        PERFORM set_config('archive.change_id',value::text,true);
    END IF;
    RETURN value;
END;
$$;

CREATE TABLE "entity-schema"."entity-version" (
    entity_id integer NOT NULL REFERENCES "entity-schema".entity,
    revision integer NOT NULL CHECK (revision>0),
    name text NOT NULL,
    entity_type_id integer NOT NULL REFERENCES "entity-schema"."entity-type",
    fields jsonb NOT NULL CHECK (jsonb_typeof(fields)='array'),
    change_id bigint NOT NULL DEFAULT "entity-data".change_id() REFERENCES "entity-data".changes,
    PRIMARY KEY (entity_id,revision)
);
ALTER TABLE "entity-schema".entity ADD FOREIGN KEY (id,published_revision)
    REFERENCES "entity-schema"."entity-version"(entity_id,revision) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE "entity-schema".draft (
    entity_id integer PRIMARY KEY REFERENCES "entity-schema".entity ON DELETE CASCADE,
    base_revision integer,
    edit_token uuid NOT NULL DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 63),
    fields jsonb NOT NULL CHECK (jsonb_typeof(fields)='array'),
    FOREIGN KEY (entity_id,base_revision) REFERENCES "entity-schema"."entity-version"
);

CREATE TABLE "entity-data".document_file (
    document_id uuid PRIMARY KEY,
    display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 180),
    byte_count integer NOT NULL CHECK (byte_count BETWEEN 1 AND 10485760),
    content_type text NOT NULL CHECK (content_type IN ('text/plain','application/pdf','image/png','image/jpeg')),
    sha256 text NOT NULL CHECK (sha256 ~ '^[0-9A-F]{64}$')
);

CREATE TABLE "entity-data"."store-version" (
    entity_id integer NOT NULL,
    record_id uuid NOT NULL,
    revision integer NOT NULL CHECK (revision>0),
    schema_revision integer NOT NULL,
    attributes jsonb NOT NULL CHECK (jsonb_typeof(attributes)='object'),
    document_id uuid NOT NULL,
    operation text NOT NULL CHECK (operation IN ('Create','Edit','Upgrade','Delete','Restore')),
    restored_from integer,
    change_id bigint NOT NULL DEFAULT "entity-data".change_id() REFERENCES "entity-data".changes,
    PRIMARY KEY (entity_id,record_id,revision),
    FOREIGN KEY (entity_id,record_id) REFERENCES "entity-data".store,
    FOREIGN KEY (entity_id,schema_revision) REFERENCES "entity-schema"."entity-version",
    FOREIGN KEY (entity_id,record_id,restored_from) REFERENCES "entity-data"."store-version"
);
ALTER TABLE "entity-data".store ADD FOREIGN KEY (entity_id,id,revision)
    REFERENCES "entity-data"."store-version" DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE "entity-data"."store-current" (
    entity_id integer NOT NULL,
    generation integer NOT NULL,
    record_id uuid NOT NULL,
    revision integer NOT NULL,
    schema_revision integer NOT NULL,
    published integer NOT NULL,
    attributes jsonb NOT NULL,
    document_id uuid NOT NULL,
    deleted boolean NOT NULL,
    label text,
    searchable text NOT NULL,
    issues jsonb NOT NULL DEFAULT '[]',
    status text GENERATED ALWAYS AS (CASE WHEN issues <> '[]' THEN 'Correction'
        WHEN schema_revision <> published THEN 'Available' ELSE 'Current' END) STORED,
    PRIMARY KEY (entity_id,generation,record_id),
    FOREIGN KEY (entity_id,record_id,revision) REFERENCES "entity-data"."store-version"
) PARTITION BY LIST(entity_id);
CREATE INDEX current_status ON "entity-data"."store-current"(entity_id,generation,status,record_id) WHERE NOT deleted;
CREATE INDEX current_deleted ON "entity-data"."store-current"(entity_id,generation,record_id) WHERE deleted;
CREATE INDEX current_browse ON "entity-data"."store-current"(entity_id,generation,record_id) WHERE NOT deleted AND status <> 'Correction';
CREATE INDEX reverse_edge ON "entity-data"."record-link"(link_id,target_id,source_id) WHERE NOT deleted;
CREATE INDEX link_page ON "entity-data"."record-link"(link_id,id) WHERE NOT deleted;

CREATE SEQUENCE "entity-data".generations START 2;
CREATE TABLE "entity-data".jobs (
    entity_id integer PRIMARY KEY REFERENCES "entity-schema".entity ON DELETE CASCADE,
    generation integer NOT NULL UNIQUE DEFAULT nextval('"entity-data".generations'),
    token uuid NOT NULL,
    stage text NOT NULL DEFAULT 'Scanning',
    checkpoint uuid,
    processed integer NOT NULL DEFAULT 0,
    total integer NOT NULL DEFAULT 0,
    heartbeat timestamptz NOT NULL DEFAULT now(),
    started timestamptz NOT NULL DEFAULT now(),
    error text,
    preview bigint,
    summary jsonb,
    repair boolean NOT NULL DEFAULT false
);
CREATE TABLE "entity-data".pending (
    generation integer REFERENCES "entity-data".jobs(generation) ON DELETE CASCADE,
    record_id uuid,
    PRIMARY KEY (generation,record_id)
);
CREATE TABLE "entity-data".obsolete (
    entity_id integer, generation integer, PRIMARY KEY(entity_id,generation)
);
CREATE FUNCTION "entity-data".track_projection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO "entity-data".pending
    SELECT generation,NEW.record_id FROM "entity-data".jobs WHERE entity_id=NEW.entity_id
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END $$;
CREATE TRIGGER track_projection AFTER INSERT ON "entity-data"."store-version"
FOR EACH ROW EXECUTE FUNCTION "entity-data".track_projection();

CREATE TABLE "entity-data"."edge-version" (
    edge_id integer NOT NULL REFERENCES "entity-data"."record-link",
    revision integer NOT NULL,
    link_id integer NOT NULL REFERENCES "entity-schema"."entity-link",
    navigation_id integer NOT NULL REFERENCES "entity-schema".navigation,
    relation text NOT NULL,
    source_type integer NOT NULL,
    source_id uuid NOT NULL,
    target_type integer NOT NULL,
    target_id uuid NOT NULL,
    operation text NOT NULL,
    change_id bigint NOT NULL DEFAULT "entity-data".change_id() REFERENCES "entity-data".changes,
    PRIMARY KEY (edge_id,revision),
    FOREIGN KEY (source_type,source_id) REFERENCES "entity-data".store,
    FOREIGN KEY (target_type,target_id) REFERENCES "entity-data".store
);
CREATE INDEX edge_source ON "entity-data"."edge-version"(navigation_id,source_type,source_id,change_id DESC);
CREATE INDEX edge_target ON "entity-data"."edge-version"(navigation_id,target_type,target_id,change_id DESC);
CREATE INDEX record_link_source ON "entity-data"."record-link"(source_type,source_id) WHERE NOT deleted;
CREATE INDEX record_link_target ON "entity-data"."record-link"(target_type,target_id) WHERE NOT deleted;
CREATE INDEX store_deleted ON "entity-data".store(entity_id,id) WHERE deleted;
CREATE INDEX store_version_as_of ON "entity-data"."store-version"(entity_id,record_id,change_id DESC,revision DESC);
CREATE INDEX store_version_latest_change ON "entity-data"."store-version"(entity_id,change_id DESC);
CREATE INDEX store_version_schema ON "entity-data"."store-version"(entity_id,schema_revision,record_id,revision DESC);
CREATE INDEX edge_version_as_of ON "entity-data"."edge-version"(edge_id,change_id DESC,revision DESC);

CREATE FUNCTION "entity-data".snapshot_edge() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='UPDATE' AND (OLD.deleted OR NEW.link_id<>OLD.link_id OR NEW.revision<>OLD.revision+1) THEN
        RAISE EXCEPTION 'Invalid link revision';
    END IF;
    IF NOT NEW.deleted AND EXISTS (SELECT FROM "entity-data".store WHERE deleted AND
        (entity_id,id) IN ((NEW.source_type,NEW.source_id),(NEW.target_type,NEW.target_id))) THEN
        RAISE EXCEPTION 'Cannot link a deleted record';
    END IF;
    INSERT INTO "entity-data"."edge-version"
        (edge_id,revision,link_id,navigation_id,relation,source_type,source_id,target_type,target_id,operation)
    SELECT NEW.id,NEW.revision,NEW.link_id,navigation_id,relation,NEW.source_type,NEW.source_id,NEW.target_type,NEW.target_id,
           CASE WHEN NEW.deleted THEN 'Delete' WHEN TG_OP='INSERT' THEN 'Create' ELSE 'Edit' END
    FROM "entity-schema"."entity-link" WHERE id=NEW.link_id AND NOT retired;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unknown or retired relationship'; END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER snapshot_edge AFTER INSERT OR UPDATE ON "entity-data"."record-link"
FOR EACH ROW EXECUTE FUNCTION "entity-data".snapshot_edge();

CREATE FUNCTION "entity-data".immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Archive history is immutable';
END;
$$;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON "entity-data".changes FOR EACH ROW EXECUTE FUNCTION "entity-data".immutable();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON "entity-schema"."entity-version" FOR EACH ROW EXECUTE FUNCTION "entity-data".immutable();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON "entity-data"."store-version" FOR EACH ROW EXECUTE FUNCTION "entity-data".immutable();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON "entity-data"."edge-version" FOR EACH ROW EXECUTE FUNCTION "entity-data".immutable();

-- Visible relationship counts and recovery.
SET LOCAL search_path = "entity-data", "entity-schema", public;

CREATE TABLE collection_state (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    epoch bigint NOT NULL DEFAULT 1,
    checkpoint integer NOT NULL DEFAULT 0,
    ready boolean NOT NULL,
    revision bigint NOT NULL DEFAULT 1
);
INSERT INTO collection_state(ready) VALUES (true);

CREATE TABLE branch_count (
    epoch bigint NOT NULL, link_id integer NOT NULL, incoming boolean NOT NULL,
    parent uuid NOT NULL, total bigint NOT NULL CHECK (total>=0),
    PRIMARY KEY(epoch,link_id,incoming,parent)
);

-- A definition belongs to exactly one navigation. Visibility in this demo is global.
CREATE VIEW visible_memberships AS
SELECT l.id,l.link_id,b.incoming,b.parent
FROM "record-link" l
CROSS JOIN LATERAL (VALUES (false,l.source_id,l.target_type,l.target_id),
                           (true,l.target_id,l.source_type,l.source_id)) b(incoming,parent,kind,child)
JOIN entity e ON e.id=b.kind
JOIN "store-current" c ON (c.entity_id,c.generation,c.record_id)=(b.kind,e.generation,b.child)
WHERE NOT l.deleted AND NOT c.deleted AND c.status<>'Correction';

CREATE FUNCTION reset_counts() RETURNS void LANGUAGE sql SET search_path="entity-data" AS $$
 UPDATE collection_state SET epoch=epoch+1,checkpoint=0,ready=false,revision=revision+1
$$;

CREATE FUNCTION reconcile_counts() RETURNS boolean LANGUAGE plpgsql
SET search_path="entity-data","entity-schema" AS $$
BEGIN
 IF EXISTS (
    SELECT FROM (SELECT link_id,incoming,parent,count(*) n FROM visible_memberships GROUP BY 1,2,3) actual
    FULL JOIN (SELECT link_id,incoming,parent,total FROM branch_count JOIN collection_state USING(epoch)
               WHERE total>0) stored USING(link_id,incoming,parent)
    WHERE n IS DISTINCT FROM total
 ) AND (SELECT ready FROM collection_state) THEN
   PERFORM reset_counts();
   RETURN false;
 END IF;
 RETURN true;
END $$;

CREATE FUNCTION count_edge() RETURNS trigger LANGUAGE plpgsql
SET search_path="entity-data","entity-schema" AS $$
DECLARE state collection_state%ROWTYPE; b record;
BEGIN
 UPDATE collection_state SET revision=revision+1 RETURNING * INTO state;
 -- The worker owns unscanned IDs. Already scanned IDs receive the same deltas as live counts.
 IF NOT state.ready AND NEW.id>state.checkpoint THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' AND NOT OLD.deleted THEN
   FOR b IN SELECT x.* FROM (VALUES (false,OLD.source_id,OLD.target_type,OLD.target_id),
                                    (true,OLD.target_id,OLD.source_type,OLD.source_id)) x(incoming,parent,kind,child)
     JOIN entity e ON e.id=x.kind
     JOIN "store-current" c ON (c.entity_id,c.generation,c.record_id)=(x.kind,e.generation,x.child)
     WHERE NOT c.deleted AND c.status<>'Correction'
   LOOP
     UPDATE branch_count SET total=total-1 WHERE epoch=state.epoch AND link_id=OLD.link_id
       AND incoming=b.incoming AND parent=b.parent;
     IF NOT FOUND THEN RAISE EXCEPTION 'Missing relationship counter'; END IF;
   END LOOP;
 END IF;
 IF NOT NEW.deleted THEN
   INSERT INTO branch_count SELECT state.epoch,link_id,incoming,parent,1
     FROM visible_memberships WHERE id=NEW.id
   ON CONFLICT(epoch,link_id,incoming,parent) DO UPDATE SET total=branch_count.total+1;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER update_counts AFTER INSERT OR UPDATE ON "record-link"
 FOR EACH ROW EXECUTE FUNCTION count_edge();

CREATE FUNCTION invalidate_counts() RETURNS trigger LANGUAGE plpgsql
SET search_path="entity-data","entity-schema" AS $$
BEGIN
 IF TG_TABLE_NAME='entity' THEN
   PERFORM reset_counts();
 ELSIF EXISTS(SELECT FROM entity WHERE id=NEW.entity_id AND generation=NEW.generation) THEN
   IF TG_OP='INSERT' THEN
     IF EXISTS (SELECT FROM "record-link" WHERE NOT deleted AND source_type=NEW.entity_id AND source_id=NEW.record_id)
        OR EXISTS (SELECT FROM "record-link" WHERE NOT deleted AND target_type=NEW.entity_id AND target_id=NEW.record_id)
     THEN PERFORM reset_counts(); END IF;
   ELSIF (OLD.deleted OR OLD.issues<>'[]') IS DISTINCT FROM (NEW.deleted OR NEW.issues<>'[]') THEN
     PERFORM reset_counts();
   ELSE
     UPDATE collection_state SET revision=revision+1;
   END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER generation_counts AFTER UPDATE OF generation ON entity
 FOR EACH ROW WHEN (OLD.generation<>NEW.generation) EXECUTE FUNCTION invalidate_counts();
CREATE TRIGGER visibility_counts AFTER INSERT OR UPDATE ON "store-current"
 FOR EACH ROW EXECUTE FUNCTION invalidate_counts();

CREATE TABLE counter_check(due timestamptz NOT NULL);
INSERT INTO counter_check VALUES (now()+interval '1 day');
CREATE FUNCTION count_batch() RETURNS boolean LANGUAGE plpgsql
SET search_path="entity-data","entity-schema" AS $$
DECLARE state collection_state%ROWTYPE; hi integer;
BEGIN
 -- Check daily without holding the mutation lock during the comparison.
 IF EXISTS(SELECT FROM collection_state WHERE ready)
    AND EXISTS(SELECT FROM counter_check WHERE due<=now()) THEN
   UPDATE counter_check SET due=now()+interval '1 day' WHERE due<=now();
   IF FOUND THEN PERFORM reconcile_counts(); RETURN true; END IF;
 END IF;
 IF NOT pg_try_advisory_xact_lock(20270101) THEN RETURN false; END IF;
 SELECT * INTO state FROM collection_state FOR UPDATE;
 IF state.ready THEN
    DELETE FROM branch_count WHERE ctid IN (SELECT ctid FROM branch_count WHERE epoch<state.epoch LIMIT 5000);
    RETURN FOUND;
 END IF;
 SELECT max(id) INTO hi FROM (SELECT id FROM "record-link" WHERE id>state.checkpoint ORDER BY id LIMIT 5000) b;
 IF hi IS NULL THEN
   UPDATE collection_state SET ready=true,revision=revision+1;
 ELSE
   INSERT INTO branch_count SELECT state.epoch,link_id,incoming,parent,count(*)
     FROM visible_memberships WHERE id>state.checkpoint AND id<=hi
     GROUP BY link_id,incoming,parent ORDER BY link_id,incoming,parent
   ON CONFLICT(epoch,link_id,incoming,parent) DO UPDATE SET total=branch_count.total+excluded.total;
   UPDATE collection_state SET checkpoint=hi;
 END IF;
 RETURN true;
END $$;

-- Endpoint history and recovery.
CREATE TABLE endpoint_event (
    navigation_id integer NOT NULL,kind integer NOT NULL,record_id uuid NOT NULL,change_id bigint NOT NULL,
    PRIMARY KEY(navigation_id,kind,record_id,change_id)
);
CREATE INDEX edge_source_page ON "edge-version"(navigation_id,source_type,source_id,edge_id,change_id);
CREATE INDEX edge_target_page ON "edge-version"(navigation_id,target_type,target_id,edge_id,change_id);
CREATE TABLE endpoint_progress(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),checkpoint integer DEFAULT 0,ready boolean);
INSERT INTO endpoint_progress(ready) VALUES (true);

CREATE VIEW endpoint_source AS
 SELECT v.edge_id,v.revision,v.navigation_id,x.kind,x.record_id,v.change_id
 FROM "edge-version" v LEFT JOIN "edge-version" old ON old.edge_id=v.edge_id AND old.revision=v.revision-1
 CROSS JOIN LATERAL (VALUES(v.source_type,v.source_id),(v.target_type,v.target_id),
                    (old.source_type,old.source_id),(old.target_type,old.target_id)) x(kind,record_id)
 WHERE x.kind IS NOT NULL;

CREATE FUNCTION log_endpoint() RETURNS trigger LANGUAGE plpgsql SET search_path="entity-data" AS $$
BEGIN
 INSERT INTO endpoint_event SELECT navigation_id,kind,record_id,change_id FROM endpoint_source
 WHERE edge_id=NEW.edge_id AND revision=NEW.revision ON CONFLICT DO NOTHING;
 RETURN NULL;
END $$;
CREATE TRIGGER log_endpoint AFTER INSERT ON "edge-version" FOR EACH ROW EXECUTE FUNCTION log_endpoint();

CREATE FUNCTION event_batch() RETURNS boolean LANGUAGE plpgsql SET search_path="entity-data" AS $$
DECLARE lo integer; hi integer;
BEGIN
 SELECT checkpoint INTO lo FROM endpoint_progress WHERE NOT ready FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT max(id) INTO hi FROM (SELECT id FROM "record-link" WHERE id>lo ORDER BY id LIMIT 10000) page;
 IF hi IS NULL THEN
   UPDATE endpoint_progress SET ready=true;
 ELSE
   INSERT INTO endpoint_event SELECT DISTINCT navigation_id,kind,record_id,change_id FROM endpoint_source
     WHERE edge_id>lo AND edge_id<=hi ON CONFLICT DO NOTHING;
   UPDATE endpoint_progress SET checkpoint=hi;
 END IF;
 RETURN true;
END $$;
COMMIT;
