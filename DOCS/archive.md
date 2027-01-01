# Document archive demo

For a clean installation, run the following standalone scripts in order against the demo database. Each script runs in its own transaction.

1. `DOCS/postgresql/create-archive.sql` creates both schemas, the partition trigger and three fixed entity types (user, folder and document).
2. `DOCS/postgresql/seed-archive.sql` optionally adds sample entities, navigation, records and relationships. Run it on a fresh archive before creating any entities.

Start the API and Angular app as usual and open `/archive`.

## Explore the archive

Follow the contains links from Дело through Договор and Акт to Счет. Дело is a folder and the other three entities are documents. Select **Created by** to open a user and see the records they created. To assign a creator, open the corresponding **created-by Сотрудник** relationship and add or edit the record and user pair. These links are demo data independent of the application's dummy login.

## Try a new document entity

1. Under **Schema**, open **Entities** and add **Contract**. Choose **document**, keep the required Name and add an optional Date field called Expires.
2. Open **Navigation** and create a context called **Agreements** with Contract as its root.
3. In **Entity links**, choose Agreements and define Дело contains Contract.
4. Switch the context selector to Agreements. Add a Contract under **Records**.
5. Under **Relationships**, open Дело contains Contract and link the contract to a folder. Repeat with another folder to see the many-to-many relationship.

Remove record links before removing their endpoints or their relationship definition. To remove an entity type, first remove its records, link definitions and navigation references.

## Storage and services

The static JRIAPP service at `/api/archive-schema` exposes the read-only EntityType lookup plus Entity, Navigation and EntityLink. Each entity stores a JSONB array of JRIAPP Field definitions. The editor supports a generated integer Id and editable String, Integer, Decimal, Bool, Date and DateTime fields. Existing records require stable field names and types. New fields on populated types must be optional.

Each navigation row selects a root type. The dynamic service at `/api/archive/{navigationId}` includes the root and all endpoints of link definitions for that navigation. Each entity becomes an Expando set named Entity plus its ID. Each link definition becomes a junction set named Link plus its ID, with two JRIAPP associations. The service builds metadata once per request. The client reloads its contexts after saving.

Records are shared across contexts by entity type. Record links belong to one link definition. Composite foreign keys enforce endpoint types. The demo's existing dummy principal still handles authentication.

## Partitioned entity store

`"entity-data".store` partitions rows by entity_id. Creating an entity definition automatically creates its partition. The database role creating types needs DDL privileges on the store and schema. Empty partitions remain after entity deletion. The attributes JSONB holds user fields. The separate document_id UUID identifies the simulated attachment. Every download returns 4096 fresh random bytes. No upload or file persistence is involved.

Select **Дело**, then follow **contains Договор**. Use the related records column to follow incoming or outgoing links. Breadcrumbs restore the parent selection and search. For this small demo, the page caches all sets in one dynamic DbContext for the active navigation. Changing context, refreshing or saving reloads it. Leaving the page disposes it.
