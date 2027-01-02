# Unified workspace and metadata-driven search

A user can locate one contract, inspect it and move between table, tree and graph without losing context. Reuse the current PrimeNG shell, lazy diagram and server paging.

Follow the [shared decisions and verification gate](00-master.md). Prerequisite: [Repeatable demo datasets and guided scenarios](01-foundation-tasks.md) verified. Track work in the [companion checklist](02-workspace-tasks.md).

## 0. Map existing navigation

1. Trace archive.component, archive.service, relationships/browser.component, designer and collection components.
2. Record the current page cache, graph budgets, back navigation, inverse labels and table-only mode.
3. Write failing transition tests before moving state.

**Acceptance**

Capture the same contract opened through each parent. Record request counts and retained row counts on a small and a high-fanout fixture.

## 1. Share selection and layout

1. Introduce a component-scoped workspace state owner.
2. Store navigation, entity, UUID, path including direction and link ID, view, query and return anchor.
3. Keep tracked entities in their owning contexts.
4. Cancel superseded loads and dispose cached contexts on switches.
5. Add resizable navigation, central view switcher and collapsible details panel with properties, relationships and history.
6. Keep Schema designer distinct from Record graph.
7. Collapse to drawers on narrow screens.

**Acceptance**

Verify table to tree to graph and back by ID, including different paths to one record. Verify keyboard resizing, focus return, browser Back, deleted selection, rapid switching and unavailable storage. Keep /archive?relationships=off functional.

## 2. Protect edits and preserve navigation

1. Guard route changes, context changes, refresh, panel closure and tab unload when edits are dirty.
2. Offer Save, Discard and Stay where possible.
3. Retain the current conflict comparison flow.
4. Persist only versioned layout preferences and explicit saved searches.
5. Keep query state per path and invalidate incompatible fields after publication.

**Acceptance**

Test failed saves, conflict reapply, cancelled navigation and late responses. Confirm returning to a branch restores its filter and position or offers a clear restart when a cursor expired.

## 3. Implement typed query semantics

1. Inspect ArchivePage.cs and PostgresPageProvider.cs.
2. Retain flat JRIAPP filters.
3. Add a versioned archive query extension for nested all/any groups with a maximum depth of 3 and 20 predicates.
4. Map stable field IDs to published typed expressions, validate operators and lengths server-side, parameterize values and reject unsupported shapes.
5. Define inclusive ranges, null versus empty, date boundaries and escaped text matches.
6. Support up to three sort keys with an ID tie-breaker.
7. Include normalized filters and order in cursor identity and cache keys.

**Acceptance**

Compare IDs against independent SQL for nested conditions, nulls, duplicate sort values, Unicode, dates, forward and reverse paging. Reject stale or unknown fields and excessive depth. Verify no duplicates or gaps and no change to unrelated JRIAPP consumers.

## 4. Build the search experience

1. Generate controls from metadata.
2. Offer Add condition, Add group, Apply, Clear and named local searches.
3. Distinguish current list, current relationship and all visible types in this navigation.
4. For cross-type text or ID search page grouped results by type on demand, with bounded requests and a continuation per type.
5. Retain unfiltered branch totals and label filtered results separately.
6. Disable unsupported expensive filters on large branches.

**Acceptance**

Find D-2027-002 globally and through both parents. Check saved-search reload, rename, incompatible field and clear. Inspect network and query plans on a 100,000-child branch. Preserve two 50-row windows, graph limits and existing server-side seeks. Add a guided search exercise.

## 5. Verify and hand off

1. Run the shared verification gate.
2. Repeat the milestone workflow from a fresh fixture, document it and verify earlier scenarios still work.
3. Confirm the prerequisites for [the next milestone](03-documents.md).

**Acceptance**

Record commands, suite totals, browser outcomes, fixture checks, unresolved limitations and changed documentation. Review the diff before marking the milestone complete.
