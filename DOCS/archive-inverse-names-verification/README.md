# Inverse name verification

Started on main at 9e89195 with only the two untracked planning files. API process 28124 and dev frontend left running. SDK 10.0.404, Node 26.13.1. Separate local inverse_102, worker_inverse_102 and scale_10301 fixtures. Baseline Release tests passed 97 with two unrelated skips, messaging 18, Angular library 346 and app 123.

On scale_10301 the seven original definitions have revision 1. D-2027-002 (UUID ending 016) belongs to cases ending 007 and 008 via definition 2. Original tree phrases use To and From, table creator phrases use Created by and Created. The rolled-back parallel References (2 to 3) and self-reference Supersedes (2 to 2) inserts succeeded. For comparison run the following against the isolated fixture.

```sql
SET search_path="entity-data","entity-schema",public;
SELECT id,source_id,relation,target_id,revision FROM "entity-link" ORDER BY id;
SELECT target_id,array_agg(source_id ORDER BY source_id) FROM "record-link" WHERE link_id=2 GROUP BY target_id HAVING count(*)>1;
SELECT count(*),md5(string_agg(l::text,',' ORDER BY id)) AS memberships FROM "record-link" l;
SELECT count(*),md5(string_agg(e::text,',' ORDER BY edge_id,revision)) AS snapshots FROM "edge-version" e;
SELECT count(*),sum(total) FROM branch_count JOIN collection_state USING(epoch);
```


## Phase 0

Baseline passed. 125 links 2923497c29877a40f5d29d6d70cabbf0, 125 edge versions 80de9be9dc486da0b6f2d947369b1b77, 187 counter rows totaling 250.


## Phase 1

Installed upgrade-archive-inverse.sql on populated test fixtures. All seven legacy labels stayed null. Fresh seed on scale_10302 named definition 2 only. Catalog metadata, read and normalization tests passed including 128 supplementary characters. Release suite 99 passed, two unrelated skips. Live descriptors now include definition revision. Save and compatibility checks follow.


## Phase 2

Release tests passed 100 with two unrelated skips. InverseEditsPreserveActiveLinksAndGuardStructuralChanges exercised named creation, replacement, stale and mixed edits, clearing, omitted fields, no-op, duplicate rollback, stable IDs and SQL comparisons.


## Phase 3

Both editors saved or cleared the label. Two sessions verified stale rejection, draft retention and comparison. Link, Move and Unlink previews kept the original endpoint order. Shared contract had two incoming arrows, the renamed breadcrumb reloaded both cases and all SQL checksums matched after clear at revision 5. Angular 346 library and 126 application tests passed.


## Phase 4

Release build clean. Data services 100 passed, two unrelated skips. Messaging 18, Angular library 346 and app 126 passed. Production build and Chrome desktop, mobile, compatibility and scale checks passed. Existing bundle warning remains.

## Browser and deployment evidence

The production preview used the Release API and isolated PostgreSQL data. Chrome DevTools MCP at 1440x900 showed [two incoming connections](desktop.jpg) with the canonical source-to-target arrow. At 390x844 the accessibility tree exposed the [named group](mobile.jpg) as a button with count two. [Clearing](fallback.jpg) restored From wording. Body width was 390 and the mobile console had no errors. After a second rename the previous breadcrumb label changed and both parent rows reloaded. Two sessions editing revision 1 produced one successful edit and one conflict. Reload and compare preserved the stale draft and showed the saved text.

On scale_10202 the designer opened five cards with zero record reads. After rename and refresh the 100,000-member collection used one query for 50 rows. Contract D-93 showed Filed under with seven cases. Expanding the case graph used 52 cards including one group. An incoming Link to case 9 and subsequent Unlink preserved canonical order and restored the original membership. Those writes intentionally added events to this disposable scale database.

New frontend with the original API showed From and hid inverse editing. Legacy omitted updates preserved names in the service tests. Reopening the upgraded preview restored inverse names. Rollback was exercised by switching hosts and checking omitted-field semantics, without downgrading the running demo. The original host and database remain unchanged. For current installations use the [clean setup scripts](../archive.md#installation-for-developers). The existing 2 MB initial bundle warning remains at about 2.25 MB. No generated clients or library sources changed.
