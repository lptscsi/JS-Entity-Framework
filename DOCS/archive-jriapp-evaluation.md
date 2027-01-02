# Evaluating JRIApp for the archive

Updated for revision `52979c1` after the five archive demo milestones. The original assessment covered `66d42ed`. The [integration guide](archive-framework.md) covers implementation details.

## Decision

**Keep JRIApp for the editable catalog, runtime-defined records and relationship pages. Keep specialized archive operations behind explicit API endpoints.** The strongest reason to retain JRIApp is that an administrator can publish a different record shape while users have edits and several related result sets open. The archive needs a consistent way to describe those fields, track changes, detect obsolete metadata and recover a draft.

The case is weaker for a read-only archive with fixed fields. For that product, start with a small typed HTTP API and a paged Angular list. The current archive already needs the more demanding editing workflow, and a rewrite would have to reproduce it.

## What the archive gets from JRIApp

| User task | Framework contribution | Work the archive still owns |
|---|---|---|
| Open an entity whose fields were defined after deployment | Metadata, dynamic entities and field information for the editor | Published schema, stable field IDs, type conversions and selection of visible definitions |
| Edit a record while another page or picker is open | Isolated query results, row validation, change tracking, scoped submission and rejection | Page ownership, cancellation, draft retention and invalidation after writes |
| Follow a relationship in either direction | Association metadata and lazy child queries | Direction, inverse names, duplicate rules, move semantics and graph layout |
| Browse very large collections | Typed page extensions, continuation boundaries and a registered PostgreSQL page provider | Membership indexes, signed cursor scope, count maintenance and the sliding grid window |
| Resolve a conflicting edit | Metadata version and structured errors with field information | Revision checks under the write lock, comparison, explicit reapply and recovery from uncertain writes |
| Publish a form, rebuild data or inspect history | The host can share the service context | Dedicated commands, immutable versions, historical labels, worker checkpoints and recovery |

The [Angular archive service](../ClientApp/projects/client-app/src/app/archive/archive.service.ts) shows the split. It initializes separate catalog, live and historical contexts. It uses `openChildren` and `openResult` for browsing and submits the selected result or catalog set. The [controller](../Application/Controllers/ArchiveController.cs) exposes separate routes for drafts, publication, jobs, inspection, upgrades, documents and history.

## What the expanded demo demonstrates

**Keep the shared editing pipeline.** Common field changes and CSV creates reuse runtime descriptors, validation and change tracking. In the [batch exercise](archive-demo-verification/04-showcase/phase-3.md), a stale middle row rolled back all three edits. A separate 21-record save committed in groups of 20 and one. The archive UI still owns transaction boundaries, progress reporting and recovery from uncertain submissions.

**Keep the query extension opt-in.** The archive resolves stable field IDs, validates nested conditions and chooses indexed sort fields. The provider handles composite paging. The archive inspector makes the resulting queries and submitted flags visible without enabling global framework tracing.

**Keep file and job lifecycles in the archive.** Uploads, ZIP downloads, schema publication and worker recovery have independent storage and retry rules. The [demo walkthrough](archive-demo-verification/README.md) verified file restoration and checkpoint recovery across restarts. The performance figures later in this document come from the earlier framework comparison.

## Two changes that test the design

### Publishing a new field while someone edits

A user begins editing a contract. Another user publishes a renamed field. The [archive service](../RIAppDemo.BLL/DataServices/Archive/ArchiveService.cs) builds a versioned descriptor for the navigation and checks it again before writing. The Angular editor retains the draft and compares fields by stable ID after reload. A compatible rename can preserve the input. A type change requires review.

This is where the framework earns its maintenance cost. The same metadata and submission model serves different entity shapes. A replacement would need an equivalent contract for field identity, validation, original values and stale submissions. The [two-session verification](archive-verification/README.md) provides a regression scenario for any alternative.

### Changing how an incoming link is named

The catalog can expose an optional `InverseRelation` field through the same metadata and edit pipeline. The [catalog service](../RIAppDemo.BLL/DataServices/Archive/ArchiveSchemaService.cs) distinguishes an omitted field from an explicit clear and checks revisions. The archive decides whether the edit can preserve a populated definition. UI formatting and the historical meaning of the forward name remain archive rules.

The [inverse-name checks](archive-inverse-names-verification/README.md) found unchanged checksums for all 125 junctions and 125 edge versions after label edits. They also illustrate an integration cost. Catalog handler registration needs an end-to-end query test because a metadata-only test can pass even when the query cannot be called.

## What the measurements establish

The [framework comparison](archive-verification/README.md) measured two versions of the archive using JRIApp. Five browser sessions supplied 100 warm observations per action. The one-million-record results below are rendered p95 times in milliseconds.

| Action | Earlier version | Framework changes |
|---|---:|---:|
| Initial 50 rows | 51.7 | 50.9 |
| Next page | 52.5 | 32.3 |
| Previous page | 32.8 | 47.5 |
| Indexed search | 45.1 | 41.1 |
| Relationship drill | 34.4 | 34.9 |
| Save | 78.6 | 78.4 |

Next-page latency improved while previous-page latency increased. Save and drill timings were close. These samples support the feasibility of the current design. They cannot establish a speed advantage over a purpose-built API because neither build removed JRIApp.

The later [large-collection benchmark](archive-large-collections-verification/README.md) measured a 100,000-child branch opening in 33.2 ms, a cached return in 33.5 ms with zero requests and a last-page jump in 32.6 ms. History for a 999,928-child case opened in 32.9 ms. These are separate workloads. The earlier ordinary-contract history measurement cannot serve as a baseline for that case.

The [seek plans](archive-large-collections-verification/seek.txt) explain why the database design matters. Starting from the membership index reduced a last-page sample from 899,979 projection entries to 51 membership lookups. The [history implementation](../RIAppDemo.BLL/DataServices/Archive/ArchiveHistory.cs) uses an endpoint event index and defers historical links until disclosure. Preserve those optimizations under any client framework.

## Costs and alternatives

| Option | Benefits | Costs and decision |
|---|---|---|
| Retain the current split | Reuses the editor and change pipeline while permitting specialized SQL and commands | Requires expertise in both JRIApp and archive persistence. Recommended for this repository. |
| Move all operations into generic entity queries and saves | More uniform client calls | Publication, historical reads and replay have different consistency and lifetime requirements. Keep their explicit contracts. |
| Replace JRIApp with Angular HTTP services and typed endpoints | Simpler contracts for fixed read models and external consumers | Requires rebuilding dynamic forms, metadata compatibility, independent edit journals and conflict recovery. Consider a separate read API if another consumer needs it. |

The team maintains both the TypeScript library and the .NET framework. Changes to shared paging or metadata behavior can affect unrelated demos. The [PostgreSQL provider](../RIAPP.DataService.PostgreSQL/PostgresPageProvider.cs) and its [registration](../Application/Startup.cs) show how to limit that risk. Keep provider capabilities opt-in and test their defaults with a second mapping. Keep archive naming, projection generations and authorization rules in the application.

A scoped result also has a lifetime. Closing a branch must release it, and an edit must survive a refresh where appropriate. The cache and disposal code in [Branches](../ClientApp/projects/client-app/src/app/archive/relationships/branches.ts) is part of the actual integration cost. A generic data layer does not eliminate that work.

## Recommendations and review criteria

1. **Keep the current division of responsibility.** Use JRIApp where an operation needs runtime metadata, tracked edits or association-aware pages. Use explicit endpoints for operations with their own commands, lifecycle or historical semantics.
2. **Require evidence before extending the framework.** Demonstrate a second consumer or independent mapping, preserve existing client behavior and test the complete HTTP path from metadata through query and save. Retain the shared-contract and concurrent-publication scenarios.
3. **Treat production readiness as a separate decision.** The default host uses a demo identity. Development can simulate four roles with different write permissions and shared record visibility. Before multi-user deployment, authenticate users and verify permission isolation for metadata, record visibility, counters, cursors and historical links. Measure write contention, rebuild duration and storage growth under sustained load. The [scalability decision](adr/0001-archive-scalability.md) documents the projection trade-offs.
4. **Revisit the choice if maintenance becomes the bottleneck.** Track time spent changing shared framework code for archive-only features and investigate repeated regressions in other consumers. If replacement becomes plausible, prototype one contract list, one related collection and one conflicting edit using direct HTTP. Hold SQL, fixtures, UI and concurrency constant. Compare rendered p95, request bytes, retained memory, implementation effort and recovery correctness.

A replacement should preserve the current correctness checks and meet the existing performance budgets while demonstrating a meaningful reduction in maintenance burden. The repository currently has no controlled comparison or engineering-cost data that establishes that benefit.
