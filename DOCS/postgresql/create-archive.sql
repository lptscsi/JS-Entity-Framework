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

COMMIT;
