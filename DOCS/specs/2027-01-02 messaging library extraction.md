# Extract the in-process messaging library and adopt it in the archive worker

Implemented on 2027-01-02. See the [implementation and verification checklist](2027-01-02%20messaging%20library%20extraction-tasks.md).

## Decision

Copy both projects from `elarnsm/ElarHSM/Common/Messaging` into this repository. Use elarnsm revision `88ef3fea51196342f53400d9036924fa5678e656` as the reference for source and tests. Leave the source repository unchanged. A clean checkout of JRIApp must build without access to elarnsm.

Keep the existing implementation, public type names, method signatures, defaults and behavior except for the namespace and dependency changes below. Preserve source attribution and license notices. Limit edits to extraction, including fixes needed to compile and run the existing tests.

## Projects and namespaces

Add three sibling projects to `AngularTest.sln`. Target `net9.0` with nullable references and implicit usings enabled.

| Target project | Source | References |
|---|---|---|
| `RIAPP.Messaging.Contracts` | `ElarHSM.MailBox.Contracts` including extensions, headers, messages, interfaces and utilities | .NET runtime only |
| `RIAPP.Messaging` | `ElarHSM.MailBox` including bus, mailbox, agent, options, propagation and scheduler | Contracts and logging abstractions |
| `RIAPP.Messaging.Tests` | `ElarHSM.Hardwareless.UnitTests/MailboxReliabilityTests.cs` and new extraction tests | Messaging projects, xUnit, test SDK, runner and test doubles as needed |

Replace the namespace prefix `ElarHSM.MailBox` with `RIAPP.Messaging` in both assemblies. Preserve suffixes including `.Events`, `.Contracts.Events`, `.Contracts.Headers` and `.Utils`. Keep the contracts project's root namespace `RIAPP.Messaging` to match its existing shared namespace layout. Move `System.Threading.Tasks.Schedulers.WorkStealingTaskScheduler` to `RIAPP.Messaging.Utils`. Keep it optional and retain `TaskScheduler.Default` as the agent default.

Update project and assembly names, references, imports, qualified names, XML documentation references and tests together. Remove source-specific build configurations and packaging metadata. Use repository conventions for Debug and Release.

## Dependency boundary

| Source dependency | Extraction change |
|---|---|
| `Microsoft.Extensions.Logging` | Keep `MessageBus(ILoggerFactory, ...)` and reference `Microsoft.Extensions.Logging.Abstractions` 9.0.6 for the logging interfaces and extensions. |
| `Microsoft.Extensions.DependencyInjection.Abstractions` | Remove the unused direct reference. Leave service registration to consumers. |
| `ElarHSM.Shared.Utils` | Replace `GetRealTypeName()` in the publisher and agent with the message type name for diagnostics. |
| `ElarHSM.Shared.OpenTelemetry` | Bring over only the correlation types and header helpers required by the public API. Put these under `RIAPP.Messaging.Diagnostics`. Use `System.Diagnostics.ActivitySource` for producer and consumer activities and `System.Text.Json` for context serialization. |
| `ElarHSM.Domain.Commands` | Substitute local test messages implementing the same routing and reply contracts. Keep test dependencies out of production projects. |

Remove the project reference to `ElarHSM.Shared`. Exclude its exporters, host configuration, external commands, UUID helpers and application services. Keep the existing `ActivityPropagator` entry points and the `context.object` header. Preserve correlation IDs across publication and consumption even when no activity listener is registered. With a listener, propagate the producer trace context to the consumer and dispose activities on success or error. Cross-application compatibility with serialized ElarHSM telemetry is outside scope.

## Behavioral acceptance criteria

- One publication reaches each matching subscription once, including overlapping type filters. Preserve endpoint routing, command conflicts, missing-handler errors and the nullable publication result. All recipients of one publication share its correlation ID.
- Keep bounded channel full modes, unbounded priority ordering and rejection of bounded priority queues. A cancelled blocked write must never arrive later. Preserve competing readers and subscription disposal.
- Preserve request/reply success, errors, timeout and caller cancellation. A failed publication must leave valid subscriptions usable.
- Preserve graceful draining, forced cancellation, stop timeout escalation and single error reporting. Retain scheduler isolation and shutdown behavior.
- Run the ported reliability suite and the checks in the linked checklist. A consumer must be able to use the bus without an ASP.NET host, database, telemetry provider or either application's services.

## Phase 2 - Archive worker adoption

After the library passes its standalone tests, replace the 750 ms idle poll in `Application/ArchiveWorker.cs` with a local notification and a periodic recovery check. Follow the recovery pattern in ElarHSM's `UpdateDirFactsBgService`. Use one serial loop for both triggers so they cannot run competing batches.

### Publish after commit

- Define an archive-specific notification interface in `RIAppDemo.BLL`. Implement it in `Application` using a fresh, payload-free `ArchiveWorkAvailable` event per publication. Register the adapter and one shared `IMessageBus` singleton in `Application/Startup.cs`. Keep the existing hosted worker registration. Only the host needs a reference to the messaging implementation.
- Publish once after `ArchiveSession.Transaction` returns successfully in `ArchiveDomain.Commit`. This covers schema actions and record change sets, including writes that populate pending work through triggers. A harmless extra check after a write is acceptable. Skip reads, rollbacks and intermediate rows in a change set.
- Treat delivery as best effort. A missing subscriber, a full mailbox or a publishing exception must leave the committed result intact. Log unexpected failures. Never retry a committed mutation because notification failed.

### Consume and recover

1. Subscribe before the first database check. Use capacity one with `BoundedChannelFullMode.DropWrite` and priority disabled. One pending signal covers any number of commits.
2. Immediately call `ArchiveSession.Work` with the host stopping token. Repeat while it returns true. PostgreSQL retains ownership of job selection, advisory locking, checkpoints, pending replay, failure status and obsolete generation cleanup.
3. When idle or another instance owns the lock, wait for a signal or a 15-second recovery timeout. Either trigger resumes the same drain loop. This covers restarts, writes from other processes and missed publications.
4. Keep at most one outstanding `IMailboxReader.Receive()`. Reuse it across timeouts because cancelling the wait leaves the underlying receive active. Consume a signal received during a drain before sleeping again.
5. Preserve the existing 30-second cancellable backoff for infrastructure failures, even during notification bursts. On host shutdown cancel waits and active work, dispose the subscription and observe any pending receive. Leave bus disposal to the host.

Keep the database schema, job state transitions, HTTP contracts and frontend unchanged. Document the new timing and recovery behavior in `DOCS/archive.md`.
