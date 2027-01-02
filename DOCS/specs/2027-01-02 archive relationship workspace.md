# Archive relationship workspace

Proposed on 2027-01-02 against `9e12410`. Follow the [execution checklist](2027-01-02%20archive%20relationship%20workspace-tasks.md). The design builds on [JRIApp archive pages](../archive-framework.md) and the [paging decision](../adr/0001-archive-scalability.md).

## Outcome

A designer can see which entity types may be connected. An archivist can find a contract under either of its cases, inspect its creator, attach an existing document, move one relationship and verify the change in history. Keep these tasks distinct. Drawing a schema connection defines a rule. Linking two records uses an existing rule. Never create a definition implicitly from a record gesture.

Keep the current archive route, navigation selector, table, history, upgrades and form designer. Default to the existing table. Add Table, Tree and Graph views for records. Put **Relationship designer** under Schema. Label the active navigation and clearly distinguish entity types from real records. Keep relationship tables available for filtering, bulk operations and fallback.

## 0. Establish the baseline

Trace the existing Angular archive component and service, JRIApp openChildren and QueryResult, and the archive BLL classes ArchiveSchemaService, ArchiveService, ArchivePage and ArchiveHistory. Capture the current record drill, picker, edit and breadcrumb behavior. Use the existing seed with 8 cases and 14 contracts. The second contract has two incoming case links. Record both link IDs, their revisions and the shared contract UUID in a disposable test fixture. Avoid assertions on translated labels or generated IDs.

## 1. Adapt the ElarHSM graph controls

Use the file import configuration as the reference under `C:/GIT/elarnsm/ElarHSM/ElarHSM.Api/AngularSrc/src/app/components/pages/file-import-config`. Inspect graph/graph-canvas, graph routing helpers, services/graph-layout.service.ts and store/import-graph-store.service.ts. Check reuse rights and dependency compatibility. Both apps use Angular and PrimeNG 19. Start with ElarHSM's ng-diagram 1.4.0, verify its peer requirements and use the Angular workspace lockfile.

1. Prove a lazy-loaded canvas can render two nodes, parallel labeled edges, a reverse edge and a cycle. Verify edge drawing, selection, zoom, fit, resize and teardown. Check that the diagram package stays out of the initial application bundle.
2. Extract only reusable canvas, routing, selection and viewport behavior into a feature-local presentation module shared by both diagrams. Use typed inputs for nodes, edges and layout and emit selection, connection intent and position changes. Keep the module independent of archive HTTP, ElarHSM generated clients, import rules and global providers. Do not edit ElarHSM. Defer a separately published library until another consumer requires it.
3. Keep the archive model directed. ElarHSM prevents cycles in its import workflow. Archive relationships can have shared targets and cycles. Use a cycle-safe layout, for example arrange strongly connected groups in layers and route return edges separately. Apply only archive business rules when validating connections.

## 2. Build the schema designer

1. Read the selected Navigation, published Entity rows and active EntityLink rows from the catalog. Show the root, connected entity types and an Add entity selector for eligible published types outside the current graph. Adding an isolated card stages a visual choice. Membership follows the root and saved links.
2. Draw one card per entity ID and one arrow per EntityLink ID from SourceId to TargetId. Show name, type, published revision and root indicator. Selecting a card highlights incoming and outgoing arrows and opens a field list. Selecting an arrow shows both endpoints, direction, relation and available actions.
3. Offer both draw-to-connect and a keyboard-accessible New relationship dialog. Preselect navigation and endpoints, require a relation name, prevent duplicate active tuples and show a preview before Save. Cancel removes the preview without a request.
4. Reuse catalog editing, validation and revision checks. The current server retires an old definition and inserts a replacement on edit. Active record links prevent retirement or replacement. Explain this before confirmation, handle a concurrent rejection, and never cascade-delete records. Re-read the catalog after success, select the returned replacement by its new identity, then renew affected live metadata. Protect unsaved drafts before any context reset.
5. Persist only schema card positions, pan and zoom in versioned local storage scoped by workspace, identity and navigation. Reconcile by stable entity ID, discard unknown entries, place newly published types and provide Reset layout. Invalid or unavailable storage must leave a usable auto-layout. Keep record content out of storage.

## 3. Introduce a shared relationship data service

Keep the existing live ArchiveContext and separate catalog and historical contexts. Add a feature-scoped relationship store under `ClientApp/projects/client-app/src/app/archive/`. Split query configuration from table activation. The current service locates parents in its breadcrumb pages and switches the current set on page activation. Tree and graph reads must accept the owning result and actual parent row without changing the table selection.

| Identity | Key and purpose |
|---|---|
| Record | Entity ID plus record UUID, shared across views |
| Relationship | Definition ID plus record-link ID, with original revision kept separately |
| Tree occurrence | Parent path, definition, direction and record identity, so shared children expand independently |
| Request | Workspace, navigation, metadata version, generation, parent, definition, direction, search, sort, page size and boundary |

1. Use typed ReadRows and openChildren for visible endpoints. Reuse capability detection and the legacy fallback. Read both directions. Use summaries to show group availability and 50+ when truncated. ArchivePage samples at most 51 per direction. Never treat a summary as complete membership or a write token.
2. For editing, test the existing Link{id} query with SourceId and TargetId equality filters. Resolve the real junction row with Id, Revision and both UUIDs before mutation. For a graph page batch the lookup for that parent and visible endpoints if necessary. Prove filtering and paging alignment with tests. Avoid a lookup per displayed row. If batching cannot be bounded with the existing query, add an opt-in typed response mapping visible child IDs to edge IDs and revisions in the same snapshot. Advertise the capability and keep older servers usable through selected-edge lookup. Document the decision.
3. Coalesce identical in-flight reads. Track consumers so closing one occurrence leaves other users of that page intact. Cancel obsolete requests and ignore late completions after collapse, navigation, identity changes or refresh. Release clean results and listeners on teardown. Keep forms outside the cache and guard unsaved changes.
4. Preserve the existing table limits of 20 breadcrumb levels and five recent pages. For the new views start with 50 rows per request, 20 retained result pages shared by tree and graph, 100 visible graph nodes and 200 arrows. Keep active parent rows alive for openChildren. Update or collapse least recently used clean branches before exceeding limits. If all are pinned, offer collapse or refocus. Never silently discard edits. No recursive prefetch or unbounded relationship scans.

## 4. Deliver the lazy tree and details panel

Use PrimeNG Tree with lazy expansion. Start at the navigation root's records. Group outgoing contains links first and make other relations and incoming links discoverable by name and direction. Keep relation labels data-driven. Expanding one group loads one page. Provide More or Next and Previous, with search scoped to the current branch. Show loading, retry, empty and expired traversal states per branch.

Keep focus, scroll, selection and expansion per occurrence. When a record repeats on the same path, show a reference with Jump to ancestor. A shared record on another path remains expandable. At depth 20 offer to refocus the branch as a new root. Selecting a row shows display value, ID, revision, fields, links and existing Edit and History actions. On narrow screens show details in a dismissible panel and return focus to the selected occurrence.

## 5. Manage record relationships

Provide the following commands through the same service for tree, graph and accessible menus. Use JRIApp public editing methods and result-scoped submit. Resolve the correct owning set even when the table displays another entity.

| Command | Required behavior |
|---|---|
| Link existing | Select a valid definition and search the opposite endpoint with the existing paged picker. Insert one junction row. |
| Create and link | Use the existing record form. If atomic creation with generated UUID and link is unavailable, explicitly label two saves. On link failure show the saved record and retry only the link. |
| Unlink | Confirm the named endpoints and direction. Logically delete only the selected junction using its original revision. |
| Move | Within the same definition update one endpoint of the selected junction with its original revision. Preserve its ID and all other parents. Disable cross-definition moves until an atomic server operation exists. |

Recheck navigation, visibility, definition, endpoint type, duplicates and revision on the server. Preserve source/target order when acting on incoming links. Show validation errors inline. Keep the draft and require explicit review on conflict. On uncertain transport outcome refresh membership before allowing retry. Never auto-replay writes. After success refresh old and new endpoints, inverse groups, creator labels, summaries, history and clean duplicates. Keep selection stable when possible. A relationship change must preserve record revisions and documents.

## 6. Add the record graph, drag and search

1. Open Graph centered on the selected record, with a choice of relationship and direction. Load only one requested neighborhood page. Deduplicate nodes across paths, retain distinct directed edges, and display partial-result indicators. Permit expand, collapse, refocus and return. Opening the schema designer must never load record neighborhoods.
2. Route a drop through the same preview dialog as menu actions. Explicitly choose Link or Move and identify the original parent for a shared child. Disable incompatible targets and explain why. Moving a diagram card only changes layout. Escape cancels. Keyboard and touch users can complete every command without dragging.
3. Add find-in-diagram for loaded nodes, highlight matching paths, fit selection and reset. Keep server search clearly separate from local find. Respect the existing PrimeNG themes, contrast, reduced motion and keyboard focus. Provide an equivalent list of directed connections for screen readers. Retain the table if the graph chunk fails to load.

## 7. Rollout and acceptance

Run the checklist in order. Require automated tests, browser evidence and measured resource bounds before enabling each view. If the optional API extension is needed, deploy additive server support first and verify against both server versions. Allow disabling the new entry points independently of the table. Rollback restores the old UI without changing committed links, history, schema or worker state. Update the archive guide with examples and record any open risks in the execution log.
