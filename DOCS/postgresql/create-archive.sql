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
    fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'array')
);

CREATE TABLE "entity-schema".navigation (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE CHECK (btrim(name) <> ''),
    root_id integer NOT NULL REFERENCES "entity-schema".entity
);

CREATE TABLE "entity-schema"."entity-link" (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    navigation_id integer NOT NULL REFERENCES "entity-schema".navigation,
    source_id integer NOT NULL REFERENCES "entity-schema".entity,
    relation text NOT NULL CHECK (btrim(relation) <> ''),
    target_id integer NOT NULL REFERENCES "entity-schema".entity,
    UNIQUE (navigation_id, source_id, relation, target_id),
    UNIQUE (id, source_id, target_id)
);

CREATE TABLE "entity-data".store (
    entity_id integer NOT NULL REFERENCES "entity-schema".entity,
    id integer GENERATED ALWAYS AS IDENTITY,
    attributes jsonb NOT NULL CHECK (jsonb_typeof(attributes) = 'object'),
    document_id uuid NOT NULL DEFAULT gen_random_uuid(),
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
    source_id integer NOT NULL,
    target_id integer NOT NULL,
    FOREIGN KEY (link_id, source_type, target_type) REFERENCES "entity-schema"."entity-link"(id, source_id, target_id),
    FOREIGN KEY (source_id, source_type) REFERENCES "entity-data".store(id, entity_id),
    FOREIGN KEY (target_id, target_type) REFERENCES "entity-data".store(id, entity_id),
    UNIQUE (link_id, source_id, target_id)
);

COMMIT;
