# Archive inverse relationship names

Proposed against `9e89195`. Follow the [execution checklist](2027-01-02%20archive%20inverse%20relationship%20names-tasks.md). Extend the existing [relationship workspace](2027-01-02%20archive%20relationship%20workspace.md) and [large collections](2027-01-02%20archive%20large%20relationship%20collections.md).

## Outcome

Let an archive administrator supply an optional inverse name on one directed definition. Given a stored edge from document A to document B, a user browsing A sees **References** and B. A user browsing B sees **Referenced by** and A. Both views resolve the same junction and revision. Moving or removing the reference from either view changes it once.

| Stored Relation | Optional InverseRelation | Source view | Target view |
|---|---|---|---|
| References | Referenced by | References | Referenced by |
| contains | Contained in | contains | Contained in |
| created-by | Created | Created by | Created |
| Supersedes | Superseded by | Supersedes | Superseded by |

The existing forward name stays canonical. Preserve its current display formatting, including the creator shortcut. No automatic translation, generated inverse definition, reverse physical edge or change to relationship cardinality.

## 0. Establish the baseline

Trace `entity-schema.entity-link` through `ArchiveSchemaService`, `ArchiveService`, Angular `LinkRow` and the designer, table, tree, graph, collection, picker and history. Record current fallback text for both directions, including created-by. Capture the seeded shared contract D-2027-002 and both case IDs. Record active link IDs, revision numbers, counts and history before the first edit.

## 1. Extend storage and catalog reads

Add nullable `inverse_relation` to `"entity-schema"."entity-link"` in `DOCS/postgresql/create-archive.sql` and provide an additive upgrade for existing archives. Existing definitions default to null. Include a named example in the optional demo seed and retain an unnamed example. Leave the existing active uniqueness key, foreign keys, link indexes, counters and event projections unchanged.

Expose nullable `InverseRelation` through catalog metadata, query, refresh and save responses. Check the live navigation metadata and its version calculation. Include the label or definition revision wherever cached descriptors depend on it. Keep association names, Link IDs, set names, permissions and cursor direction independent of display text. A new client reading old metadata must detect the missing field, hide editing and preserve legacy rendering.

Trim outer whitespace and normalize blank to null. Accept Unicode, punctuation and matching forward and inverse text for symmetric relationships. Proposed limit is 128 Unicode code points after trimming. Reject line breaks, control characters and longer names with a field-specific error. Apply the same rules in both editors, on the server and through storage constraints where practical. Render labels as plain text.

## 2. Edit a live definition safely

The existing catalog update retires and replaces a definition and rejects active links. Add a separate in-place path for inverse-only edits. Compare persisted navigation, source, target and forward relation under the archive write lock. Require the expected revision and an active definition. A successful change preserves ID, increments definition revision once and refreshes relevant metadata. Reject stale and retired edits without overwriting newer values. A normalized no-op leaves the revision unchanged.

Distinguish omitted fields from explicit clearing. Legacy clients must preserve an existing name on updates. On creation accept an optional inverse name. For structural replacements carry the old name forward when omitted, allow an explicit override and retain all existing duplicate and active-link guards. A mixed edit must never bypass these guards. Roll back the entire batch on failure.

Do not rewrite record links, immutable edge versions or record history. Label edits generate no record-level events or recount jobs. Historical views keep the stored forward name and original direction from the edge snapshot. Do not retroactively describe old events with the current inverse name. Versioned inverse labels in history are outside this change.

## 3. Add authoring and directional display

1. In `relationships/designer.component` and the catalog relationship form add **Inverse name (optional)** with a preview of both endpoint phrases. Allow editing the inverse name of a populated definition. Adjust the designer duplicate check to recognize the selected definition while still blocking a duplicate of another one. Distinguish Save label from structural replacement. Cancel performs no write. Retain the draft on a revision conflict and offer reload for comparison.
2. Centralize directional formatting in the archive frontend. For incoming navigation with a configured inverse, show that name with the source type. Otherwise retain each surface's existing fallback, including **From** and the creator-specific wording. Keep explicit direction accessible through text or accessible names. When two definitions share display text, include the forward name or stable ID to disambiguate. Use link ID and direction for selection and identity.
3. Apply the formatter to table summaries, breadcrumbs, tree groups, collection headings, graph groups, accessible connections and relationship pickers. A directed arrow and the final Link, Move or Unlink preview always read source, canonical relation, target. Never put inverse text on a forward arrow. Where a user begins from the target, show the incoming phrase alongside the canonical preview. Render one arrow per relationship in the schema designer.
4. After save, refresh affected catalog rows and invalidate cached labels, including open breadcrumbs and cached branch headings. Preserve the current navigation, endpoint selection, filters, scroll position and unrelated drafts where valid. Another session picks up changes on refresh. Reuse loaded metadata without per-row lookups. Preserve the 20-page cache, 100-card and 200-arrow limits and the large collection grid.

## 4. Verify and release

Run the checklist on isolated fixtures. Require identical endpoint IDs, membership, direction, counts, historical events and graph topology before and after a label-only change. Confirm the only intended data changes are the definition label, revision and required metadata invalidation. Check both endpoints after reload and after clearing. Confirm no new per-row requests or additional relationship pages.

Deploy the database upgrade first, then the compatible API, then the UI. Verify older catalog payloads and mixed client versions. Roll back the UI first and retain the additive column and saved names. Disable label writes if reverting the API. Update the user and operator guides with the preview, fallback behavior, conflict handling and historical semantics.
