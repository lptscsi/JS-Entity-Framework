using AngularTest;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Types;
using System.Text.Json;
using RIAPP.Messaging;
using RIAppDemo.BLL.DataServices.Archive;
using Xunit;

namespace RIAPP.DataService.Tests;

// This test commits real edits. Keep it separate from the rollback-only archive suite.
public class ArchiveWorkerPostgresTests
{
    private const string Variable = "JRIAPP_TEST_ARCHIVE_WORKER";

    private sealed class WorkerFactAttribute : FactAttribute
    {
        public WorkerFactAttribute()
        {
            if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(Variable)))
                Skip = $"Set {Variable} to a fresh local jriapp_archive_worker_* database.";
        }
    }

    [WorkerFact]
    public async Task ResumesCheckpointReplaysMissedEditAndWakesOnNextCommit()
    {
        var config = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable(Variable));
        if (config.Host is not ("localhost" or "127.0.0.1") ||
            config.Database?.StartsWith("jriapp_archive_worker_", StringComparison.Ordinal) != true)
            throw new InvalidOperationException("Use a disposable local worker database.");
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        var settings = new ConfigurationManager();
        settings["ConnectionStrings:DBConnectionStringADW"] = config.ConnectionString;
        var services = new ServiceCollection();
        new Startup(settings, null).ConfigureServices(services);
        services.AddSingleton<Microsoft.Extensions.Logging.ILoggerFactory>(NullLoggerFactory.Instance);
        await using var provider = services.BuildServiceProvider();
        await using var scope = provider.CreateAsyncScope();
        var db = provider.GetRequiredService<NpgsqlDataSource>();
        await using var connection = await db.OpenConnectionAsync(stop.Token);
        var session = new ArchiveSession(connection, stop.Token);
        var bus = provider.GetRequiredService<IMessageBus>();
        var service = scope.ServiceProvider.GetRequiredService<ArchiveSchemaService>();
        service.Cancellation = stop.Token;
        var id = Guid.NewGuid();
        const string generation = """SELECT generation FROM "entity-schema".entity WHERE id=2""";
        var original = await session.Number(generation);
        using var reader = new ArchiveService(DynamicMetadataTests.CreateContainer<ArchiveService>(),db);
        await reader.Initialize(1);
        var parent=(await session.Records(2)).OrderBy(x=>x.Id).First().Id;
        var request=new QueryRequest{dbSetName="Entity3",pageSize=1,pageCount=1,page=new(),
            metadataVersion=reader.ServiceGetMetadata().metadataVersion,
            extensions=JsonSerializer.SerializeToElement(new{parent,link=2,counts=true})};
        async Task StartPage()
        {
            request.page=new();
            var first=await reader.Page(request,null);
            Assert.NotNull(first.page.next);
            request.page=new(first.page.next,"forward");
        }
        await StartPage();
        using (var audit = bus.Subscribe(typeof(ArchiveWorkAvailable)))
        {
            await service.Job(2, "status", id);
            await Assert.ThrowsAsync<ArgumentException>(() => service.Job(2, "invalid", id));
            var signal = audit.MailboxReader.Receive();
            Assert.False(signal.IsCompleted);
            await service.Job(2, "repair", id);
            await signal.WaitAsync(stop.Token);
            var extra = audit.MailboxReader.Receive();
            Assert.False(extra.IsCompleted);
            audit.Dispose();
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => extra.WaitAsync(stop.Token));
        }

        await session.Execute("SELECT pg_advisory_lock(20270102)");
        try { Assert.False(await ArchiveSession.Work(db, stop.Token)); }
        finally { await session.Execute("SELECT pg_advisory_unlock(20270102)"); }
        Assert.True(await ArchiveSession.Work(db, stop.Token));
        Assert.Equal(1, await session.Number("""SELECT 1 FROM "entity-data".jobs WHERE checkpoint IS NOT NULL"""));

        var worker = provider.GetServices<IHostedService>().OfType<ArchiveWorker>().Single();
        var clock = new ArchiveWorkerTests.ManualClock();
        var loop = worker.RunAsync(token => ArchiveSession.Work(db, token), clock, stop.Token);
        try
        {
            var poll = await clock.Next(15);
            var active = await session.Number(generation);
            Assert.NotEqual(original, active);
            await Assert.ThrowsAsync<ArgumentException>(()=>reader.Page(request,null));
            await StartPage();
            Assert.Equal(0, await session.Number("""SELECT count(*) FROM "entity-data".obsolete"""));
            Assert.Equal(0, await session.Number("""SELECT count(*) FROM "entity-data"."store-current" WHERE entity_id=2 AND generation=$1""", original));

            // A disconnected publisher must not turn a committed repair into a failed request.
            var offline = new MessageBus(NullLoggerFactory.Instance);
            offline.Dispose();
            await using var other = provider.CreateAsyncScope();
            using var remote = new ArchiveSchemaService(other.ServiceProvider.GetRequiredService<IServiceContainer<ArchiveSchemaService>>(), db,
                new ArchiveNotifier(offline, NullLogger<ArchiveNotifier>.Instance));
            await remote.Job(2, "repair", id);
            Assert.True(await ArchiveSession.Work(db, stop.Token));
            var record = (await session.Records(2)).First();
            var title = (await session.Definitions(2)).Single().Display.Id;
            await ArchiveSession.Transaction(db, "worker test", stop.Token, s => s.Save(1, 2,
                new(record.Id, record.Revision, 1, new() { [title] = $"Recovery {record.Revision}" }, "Edit")));
            Assert.True(await session.Number("""SELECT count(*) FROM "entity-data".pending""") > 0);
            await Assert.ThrowsAsync<ArgumentException>(()=>reader.Page(request,null));
            poll();
            await clock.Next(15);
            Assert.Equal(0, await session.Number("""SELECT count(*) FROM "entity-data".pending"""));
            var recovered = await session.Number(generation);
            Assert.NotEqual(active, recovered);
            Assert.Equal(record.Revision + 1, await session.Number("""
                SELECT revision FROM "entity-data"."store-current" WHERE entity_id=2 AND generation=$1 AND record_id=$2
                """, recovered, record.Id));

            await service.Job(2, "repair", Guid.NewGuid());
            await clock.Next(15);
            Assert.NotEqual(recovered, await session.Number(generation));
            Assert.Equal(0, await session.Number("""SELECT count(*) FROM "entity-data".jobs"""));
        }
        finally
        {
            stop.Cancel();
            await loop.WaitAsync(TimeSpan.FromSeconds(5));
        }
    }
}
