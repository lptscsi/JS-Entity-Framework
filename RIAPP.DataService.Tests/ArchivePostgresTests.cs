using Npgsql;
using RIAPP.DataService.Core.Types;
using RIAppDemo.BLL.DataServices.Archive;
using System.Text.Json;
using System.Text.Json.Nodes;
using Xunit;

namespace RIAPP.DataService.Tests;

// Use an isolated, freshly seeded archive. Tests roll back all writes.
public class ArchivePostgresTests
{
    private const string Variable = "JRIAPP_TEST_ARCHIVE";

    private sealed class DatabaseFactAttribute : FactAttribute
    {
        public DatabaseFactAttribute()
        {
            if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(Variable)))
                Skip = $"Set {Variable} to a disposable local jriapp_archive_* database.";
        }
    }

    private static async Task Run(Func<ArchiveSession, Task> test)
    {
        var config = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable(Variable));
        if (config.Host is not ("localhost" or "127.0.0.1") || !config.Database.StartsWith("jriapp_archive_"))
            throw new InvalidOperationException("Use an isolated local archive database.");
        await using var connection = new NpgsqlConnection(config.ConnectionString);
        await connection.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var session = new ArchiveSession(connection, default);
        await session.Execute("SELECT pg_advisory_xact_lock(20270101)");
        await test(session);
        await transaction.RollbackAsync();
    }

    [DatabaseFact]
    public Task SortedPagesRoundTripAndRejectChangedCriteria() => Run(async _ =>
    {
        await using var db = NpgsqlDataSource.Create(Environment.GetEnvironmentVariable(Variable));
        using var service = new ArchiveService(DynamicMetadataTests.CreateContainer<ArchiveService>(), db);
        await service.Initialize(1);
        service.GetMetadata();
        foreach (var direction in new[] { SortOrder.ASC, SortOrder.DESC })
        {
            QueryRequest request = new() { dbSetName="Entity3", pageCount=1, pageSize=5, isIncludeTotalCount=true };
            request.sortInfo.SortItems.Add(new() {fieldName="Reference",sortOrder=direction});
            var first = await service.Page(request, "{}");
            Assert.Equal(14,first.totalCount);
            var cursor = JsonSerializer.SerializeToNode(first.extraInfo)["next"].ToString();
            var second = await service.Page(request, JsonSerializer.Serialize(new {cursor}));
            Assert.Equal(10,first.getResult().Concat(second.getResult()).Select(row=>row["Id"]).Distinct().Count());
            var previous = JsonSerializer.SerializeToNode(second.extraInfo)["previous"].ToString();
            var back = await service.Page(request,JsonSerializer.Serialize(new {cursor=previous,back=true}));
            Assert.Equal(first.getResult().Select(row=>row["Id"]),back.getResult().Select(row=>row["Id"]));
            await Assert.ThrowsAsync<ArgumentException>(()=>service.Page(request,JsonSerializer.Serialize(new {cursor,search="other"})));
        }
    });

    [DatabaseFact]
    public Task RecordWritesKeepOmittedFieldsAndRejectStaleEdits() => Run(async s =>
    {
        var definition = (await s.Definitions(2)).Single();
        var record = (await s.Records(2)).First();
        string title = definition.Display.Id;
        string reference = definition.Columns.Single(c => c.Field.fieldName == "Reference").Id;
        var edit = new ArchiveSession.Mutation(record.Id, record.Revision, 1, new JsonObject { [title] = "Updated" }, "Edit");
        var saved = await s.Save(1, 2, edit);
        Assert.Equal(record.Revision + 1, saved.Revision);
        Assert.Equal(record.Document, saved.Document);
        var updated = (await s.Records(2, record.Id)).Single();
        Assert.Equal(record.Attributes[reference].ToString(), updated.Attributes[reference].ToString());
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.Save(1, 2, edit));
        var noOp = await s.Save(1, 2, edit with { Revision = saved.Revision });
        Assert.False(noOp.Changed);
        var clear = await s.Save(1, 2, edit with { Revision = saved.Revision, Values = new() { [reference] = null } });
        var cleared = (await s.Records(2, record.Id)).Single().Attributes;
        Assert.True(cleared.ContainsKey(reference));
        Assert.Null(cleared[reference]);
        Assert.Equal("Updated", cleared[title].ToString());
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.Save(1, 2, edit with { Revision = clear.Revision, Operation = "Delete" }));
        int other = await s.Number("""
            INSERT INTO "entity-schema".navigation(name,root_id) VALUES ('Second context',2) RETURNING id
            """);
        var restored = await s.Save(other, 2, edit with { Revision = clear.Revision, Operation = "Restore", RestoreFrom = record.Revision, Values = new() });
        Assert.Equal(clear.Revision + 1, restored.Revision);
        Assert.True(JsonNode.DeepEquals(record.Attributes, (await s.Records(2, record.Id)).Single().Attributes));
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.EnsureVisible(other, 3));
    });

    [DatabaseFact]
    public Task HistoryFailureRollsBackEarlierWrites() => Run(async s =>
    {
        var rows = await s.Records(2);
        var name = (await s.Definitions(2)).Single().Display.Id;
        await s.Execute("SAVEPOINT batch");
        await s.Execute("""
            CREATE FUNCTION pg_temp.fail_history() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                IF NEW.attributes @> '{"invalid":true}' OR NEW.attributes::text LIKE '%induced failure%' THEN
                    RAISE EXCEPTION 'history insert failed';
                END IF;
                RETURN NEW;
            END $$;
            CREATE TRIGGER fail_history BEFORE INSERT ON "entity-data"."store-version"
                FOR EACH ROW EXECUTE FUNCTION pg_temp.fail_history()
            """);
        await s.Save(1, 2, new(rows[0].Id, rows[0].Revision, 1, new() { [name] = "first" }, "Edit"));
        var error = await Assert.ThrowsAsync<PostgresException>(() => s.Save(1, 2,
            new(rows[1].Id, rows[1].Revision, 1, new() { [name] = "induced failure" }, "Edit")));
        Assert.Equal("history insert failed", error.MessageText);
        await s.Execute("ROLLBACK TO SAVEPOINT batch");
        Assert.Equal(rows[0].Revision, (await s.Records(2, rows[0].Id)).Single().Revision);
        Assert.Empty(await s.Records(2, rows[0].Id, rows[0].Revision + 1));
    });

    [DatabaseFact]
    public Task PublishedSchemaLeavesRecordsUntilUpgradeAndRejectsStalePreview() => Run(async s =>
    {
        var schema = (await s.Definitions(2)).Single();
        var fields = schema.Metadata.DeepClone().AsArray();
        fields.Add(JsonNode.Parse("""{"fieldName":"Owner","dataType":"String","isNullable":false}"""));
        var draft = await s.SaveDraft(new(2, schema.Name, 2, 1, Guid.Empty, fields));
        Assert.Single(await s.Definitions(2));
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.SaveDraft(draft with { Token = Guid.NewGuid() }));
        var task = JsonSerializer.SerializeToNode(await s.Job(2,"start",draft.Token));
        int generation=task["generation"].GetValue<int>();
        await s.Job(2,"cancel",draft.Token);
        await s.Job(2,"resume",draft.Token);
        async Task Build()
        {
            for(int i=0;i<4;i++)
            {
                var job=JsonSerializer.SerializeToNode(await s.Job(2,"status",draft.Token));
                if(job["stage"].ToString()=="Indexing")break;
                int checkpoint=await s.Number("""SELECT checkpoint FROM "entity-data".jobs WHERE entity_id=2""");
                await s.Scan(2,generation,checkpoint,false,draft.Token);
            }
            await s.Finish(2,generation,false,draft.Token,true);
        }
        await Build();
        var preview = JsonSerializer.SerializeToNode(await s.Preview(2));
        var confirm = new ArchiveSession.Confirm(1, draft.Token, preview["preview"].GetValue<long>(), 8);
        var record = (await s.Records(2)).First();
        await s.Save(1, 2, new(record.Id, record.Revision, 1, new() { [schema.Display.Id] = "Race" }, "Edit"));
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.Preview(2, confirm));
        await s.Execute("""UPDATE "entity-data".jobs SET stage='Scanning' WHERE entity_id=2""");
        await Build();
        var latest = JsonSerializer.SerializeToNode(await s.Preview(2));
        confirm = confirm with { Preview = latest["preview"].GetValue<long>() };
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.Preview(2, confirm with { Acknowledged = 0 }));
        await s.Preview(2, confirm);
        var current = (await s.Records(2)).First();
        Assert.Equal(1, current.Schema);
        var field = draft.Fields.Last()["fieldId"].ToString();
        ArchiveSession.Mutation upgrade = new(current.Id, current.Revision, 2, new() { [field] = "Owner" }, "Upgrade");
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.Save(1, 2, upgrade with { Schema = 1 }));
        var saved = await s.Save(1, 2, upgrade);
        Assert.Equal(current.Document, saved.Document);
        Assert.Equal(current.Revision + 1, saved.Revision);
        Assert.False((await s.Save(1, 2, upgrade with { Revision = saved.Revision })).Changed);
        var rollback = await s.SaveDraft(new(2, schema.Name, 2, 2, Guid.Empty, schema.Metadata));
        await s.Discard(2, rollback.Token);
        Assert.Empty(await s.Drafts(2));
    });

    [DatabaseFact]
    public Task WaitingWriterCanCancelWithoutRunningTheMutation() => Run(async s =>
    {
        await using var db = NpgsqlDataSource.Create(Environment.GetEnvironmentVariable(Variable));
        using var cancel = new CancellationTokenSource(TimeSpan.FromMilliseconds(300));
        bool ran = false;
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            ArchiveSession.Transaction(db, "Test", cancel.Token, writer =>
            {
                ran = true;
                return Task.FromResult(true);
            }));
        Assert.False(ran);
    });

    [DatabaseFact]
    public Task HistoryPagesAreBoundedAndDisjoint() => Run(async s =>
    {
        var record = (await s.Records(2)).First();
        var title = (await s.Definitions(2)).Single().Display.Id;
        for (int i = 0; i < 20; ++i)
        {
            // Simulate separate change sets while keeping the fixture rollback-only.
            await s.Execute("SELECT set_config('archive.change_id','',true)");
            await s.Save(1, 2, new(record.Id, record.Revision + i, 1, new() { [title] = "Change " + i }, "Edit"));
        }
        var first = JsonSerializer.SerializeToNode(await s.History(1, 2, record.Id, 0));
        Assert.True(first["more"].GetValue<bool>());
        Assert.Equal(20, first["page"].AsArray().Count);
        var last = JsonSerializer.SerializeToNode(await s.History(1, 2, record.Id, 20));
        Assert.False(last["more"].GetValue<bool>());
        Assert.Equal(record.Revision, Assert.Single(last["page"].AsArray())["entry"]["revision"].GetValue<int>());
    });

    [DatabaseFact]
    public Task MovingAnEdgeLeavesAnEventWithoutRevivingTheOldEndpoint() => Run(async s =>
    {
        var edge = (await s.Query("""
            SELECT link_id,id,source_id,target_id,revision FROM "entity-data"."record-link"
            WHERE source_type=2 AND target_type=3 AND NOT deleted ORDER BY id LIMIT 1
            """, r => (Link: r.GetInt32(0), Id: r.GetInt32(1), Parent: r.GetInt32(2),
                Child: r.GetInt32(3), Revision: r.GetInt32(4)))).Single();
        int nextParent = (await s.Records(2)).Last().Id;
        await s.Edge(1, edge.Link, edge.Id, edge.Revision, nextParent, edge.Child, false);
        var page = JsonSerializer.SerializeToNode(await s.History(1, 2, edge.Parent, 0))["page"].AsArray();
        bool IncludesChild(JsonNode row) => row["edges"].AsArray().Any(e =>
            e["relation"].ToString() == "contains" && e["id"].GetValue<int>() == edge.Child);
        Assert.Equal("Relationships", page.First()["entry"]["operation"].ToString());
        Assert.False(IncludesChild(page.First()));
        Assert.True(IncludesChild(page.Last()));
    });

    [DatabaseFact]
    public Task TimelineResolvesPriorParentsAndCreatorName() => Run(async s =>
    {
        var edges = await s.Query("""
            SELECT e.link_id,e.id,e.source_id,e.target_id,e.revision FROM "entity-data"."record-link" e
            WHERE e.source_type=2 AND e.target_type=3 AND NOT e.deleted ORDER BY e.id
            """, r => (Link: r.GetInt32(0), Id: r.GetInt32(1), Parent: r.GetInt32(2), Child: r.GetInt32(3), Revision: r.GetInt32(4)));
        var shared = edges.GroupBy(e => e.Child).Single(g => g.Count() == 2).First();
        int creator = await s.Number("""
            SELECT target_id FROM "entity-data"."record-link"
            WHERE source_type=3 AND target_type=1 AND source_id=$1 AND NOT deleted
            """, shared.Child);
        var employee = (await s.Records(1, creator)).Single();
        var name = (await s.Definitions(1)).Single().Display.Id;
        await s.Save(1, 1, new(employee.Id, employee.Revision, 1, new() { [name] = "Updated employee" }, "Edit"));
        await s.Edge(1, shared.Link, shared.Id, shared.Revision, 0, 0, true);
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.Edge(1, shared.Link, shared.Id, shared.Revision, 0, 0, true));
        var page = JsonSerializer.SerializeToNode(await s.History(1, 3, shared.Child, 0))["page"].AsArray();
        int Parents(JsonNode row) => row["edges"].AsArray().Count(e => !e["outgoing"].GetValue<bool>());
        Assert.Equal(1, Parents(page.First()));
        Assert.Equal(2, Parents(page.Last()));
        Assert.Contains("Updated employee", page.First().ToJsonString());
        Assert.Contains(page.Last()["edges"].AsArray(), e => e["label"].ToString() == employee.Attributes[name].ToString());
        Assert.DoesNotContain("Updated employee", page.Last().ToJsonString());
    });
}
