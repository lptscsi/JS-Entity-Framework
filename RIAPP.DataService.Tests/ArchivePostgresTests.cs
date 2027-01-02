using Npgsql;
using System.Security.Claims;
using RIAPP.DataService.Core.Security;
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

    [DatabaseFact]
    public Task InverseEditsPreserveActiveLinksAndGuardStructuralChanges() => Run(async s =>
    {
        await using var db=NpgsqlDataSource.Create(Environment.GetEnvironmentVariable(Variable));
        using var catalog=new ArchiveSchemaService(DynamicMetadataTests.CreateContainer<ArchiveSchemaService>(),db);
        async Task<Expando> Save(int id,int revision,string label,string relation="contains",bool omitted=false)
        {
            Expando row=new(){["Id"]=id,["NavigationId"]=1,["SourceId"]=2,["TargetId"]=3,
                ["Relation"]=relation,["InverseRelation"]=label};
            ValuesList values=[new(){fieldName="Revision",orig=revision.ToString()}];
            if(!omitted)values.Add(new(){fieldName="InverseRelation",flags=(int)ValueFlags.Changed,val=label});
            await catalog.Write(s,new("EntityLink",row,id==0?ArchiveDomain.Change.Insert:ArchiveDomain.Change.Update,values));
            return row;
        }
        const string snapshot="""
            SELECT (SELECT md5(string_agg(l::text,',' ORDER BY id)) FROM "entity-data"."record-link" l),
                   (SELECT md5(string_agg(e::text,',' ORDER BY edge_id,revision)) FROM "entity-data"."edge-version" e),
                   (SELECT sum(total)::bigint FROM "entity-data".branch_count),(SELECT count(*) FROM "entity-data".jobs)
            """;
        Task<List<string>> State()=>s.Query(snapshot,r=>$"{r[0]} {r[1]} {r[2]} {r[3]}");
        var before=await State();
        await s.Execute("SAVEPOINT batch");
        var saved=await Save(2,1,"  Example  ");
        Assert.Equal(2,saved["Id"]);
        Assert.Equal(2,saved["Revision"]);
        Assert.Equal("Example",saved["InverseRelation"]);
        Assert.Equal(2,(await Save(2,2,"Example"))["Revision"]);
        Assert.Equal("Example",(await Save(2,2,null,omitted:true))["InverseRelation"]);
        await Assert.ThrowsAsync<InvalidOperationException>(()=>Save(2,1,"stale"));
        await Assert.ThrowsAsync<InvalidOperationException>(()=>Save(2,2,"mixed","changed"));
        Assert.Equal(3,(await Save(2,2,"Renamed"))["Revision"]);
        Assert.Null((await Save(2,3," "))["InverseRelation"]);
        Assert.Equal(before,await State());
        var added=await Save(0,0,"Referenced by","References");
        var replacement=await Save((int)added["Id"],1,null,"Supersedes",true);
        Assert.NotEqual(added["Id"],replacement["Id"]);
        Assert.Equal("Referenced by",replacement["InverseRelation"]);
        await Assert.ThrowsAsync<InvalidOperationException>(()=>Save((int)added["Id"],2,"retired","References"));
        await Assert.ThrowsAsync<PostgresException>(()=>Save(0,0,"duplicate"));
        await s.Execute("ROLLBACK TO batch");
        Assert.Equal(1,await s.Number("""SELECT revision FROM "entity-schema"."entity-link" WHERE id=2"""));
    });

    [Fact]
    public void InverseNamesUseUnicodeCodePointsAndRejectControls()
    {
        Assert.Null(ArchiveSchemaService.NormalizeInverse(null));
        Assert.Null(ArchiveSchemaService.NormalizeInverse("   "));
        Assert.Equal("<links>",ArchiveSchemaService.NormalizeInverse("  <links>  "));
        var name=string.Concat(Enumerable.Repeat("\U0001F517",128));
        Assert.Equal(name,ArchiveSchemaService.NormalizeInverse(name));
        foreach(var value in new[]{name+"x","a\nb","a\tb","\u2028"})
            Assert.Equal("InverseRelation",Assert.Throws<ArchiveValidationException>(
                ()=>ArchiveSchemaService.NormalizeInverse(value)).Field);
    }

    [DatabaseFact]
    public Task CatalogPublishesOptionalInverseNames() => Run(async s =>
    {
        await using var db=NpgsqlDataSource.Create(Environment.GetEnvironmentVariable(Variable));
        using var catalog=new ArchiveSchemaService(DynamicMetadataTests.CreateContainer<ArchiveSchemaService>(),db);
        var fields=catalog.GetMetadata().DbSets["EntityLink"].fieldInfos;
        Assert.True(fields.Single(x=>x.fieldName=="InverseRelation").isNullable);
        Assert.All(await catalog.Read("EntityLink"),row=>Assert.True(row.ContainsKey("InverseRelation")));
    });

    [DatabaseFact]
    public async Task CompetingUnlinksRollbackAndLeaveCountersConsistent()
    {
        var config = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable(Variable));
        if (config.Host is not ("localhost" or "127.0.0.1") || !config.Database.StartsWith("jriapp_archive_"))
            throw new InvalidOperationException("Use an isolated local archive database.");
        await using var db = NpgsqlDataSource.Create(config.ConnectionString);
        async Task Attempt()
        {
            await using var conn = await db.OpenConnectionAsync();
            await using var tx = await conn.BeginTransactionAsync();
            var session = new ArchiveSession(conn,CancellationToken.None);
            await session.Execute("SELECT pg_advisory_xact_lock(20270101)");
            await session.Execute("""
                UPDATE "entity-data"."record-link" SET deleted=true,revision=revision+1
                WHERE id=(SELECT min(id) FROM "entity-data"."record-link" WHERE NOT deleted)
                """);
            Assert.Equal(1,await session.Number("""SELECT "entity-data".reconcile_counts()::int"""));
            await tx.RollbackAsync();
        }
        await Task.WhenAll(Attempt(),Attempt());
        await using var verify = db.CreateCommand("""SELECT "entity-data".reconcile_counts()""");
        Assert.True((bool)(await verify.ExecuteScalarAsync())!);
    }

    private sealed class Signal : IArchiveNotifier
    {
        public int Count { get; private set; }
        public Task NotifyAsync() { Count++; return Task.CompletedTask; }
    }

    private sealed class Writer(NpgsqlDataSource db, Signal signal, string name) : ArchiveService(
        DynamicMetadataTests.CreateContainer<ArchiveService>(new UserProvider(() =>
            new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, name)])))), db, signal)
    {
        public Task Batch(Func<ArchiveSession,Task<bool>> work) => Commit(work);
    }

    [DatabaseFact]
    public async Task IsolatedPrincipalsAndFailedBatchNeverSignalsWorker()
    {
        var config = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable(Variable));
        if (config.Host is not ("localhost" or "127.0.0.1") || !config.Database.StartsWith("jriapp_archive_"))
            throw new InvalidOperationException("Use an isolated local archive database.");
        await using var db = NpgsqlDataSource.Create(config.ConnectionString);
        var signal = new Signal();
        using var first = new Writer(db, signal, "first");
        using var second = new Writer(db, signal, "second");
        await Task.WhenAll(first.Initialize(1),second.Initialize(1));
        Assert.NotEqual(first.MetadataVersion,second.MetadataVersion);
        Guid id = default;
        int revision = 0;
        await Assert.ThrowsAsync<InvalidOperationException>(() => first.Batch(async session =>
        {
            var rows = await session.Records(2);
            var field = (await session.Definitions(2)).Single().Display.Id;
            id = rows[0].Id;
            revision = rows[0].Revision;
            await session.Save(1,2,new(id,revision,1,new(){[field]="First edit"},"Edit"));
            await session.Save(1,2,new(rows[1].Id,rows[1].Revision+1,1,new(){[field]="Stale"},"Edit"));
            throw new Exception("Stale revision was accepted");
        }));
        Assert.NotEqual(Guid.Empty,id);
        Assert.Equal(0,signal.Count);
        await Run(async session => Assert.Equal(revision,(await session.Records(2,id)).Single().Revision));
    }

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
    public Task DocumentReferencesBelongToRecordRevisions() => Run(async s =>
    {
        var id = Guid.Parse("01900000-0000-7000-8000-000000000016");
        var shared = (await s.Records(3,id)).Single();
        var parents = await s.Query("""
            SELECT l.source_id,v.document_id FROM "entity-data"."record-link" l
            JOIN "entity-data"."store-version" v ON v.record_id=l.target_id AND v.entity_id=l.target_type
            WHERE l.target_id=$1 AND l.link_id=2 AND NOT l.deleted
            """, r=>(Parent:r.GetGuid(0),Document:r.GetGuid(1)), id);
        Assert.Equal(2,parents.Select(p=>p.Parent).Distinct().Count());
        Assert.All(parents,p=>Assert.Equal(shared.Document,p.Document));
        var folder = (await s.Records(2,parents[0].Parent)).Single();
        Assert.NotEqual(Guid.Empty,folder.Document);
        Assert.Empty(await s.Records(3,id,99));
        var title = (await s.Definitions(3)).Single().Display.Id;
        var created = await s.Save(1,3,new(null,0,1,new(){[title]="No bytes"},"Create"));
        Assert.NotEqual(Guid.Empty,created.Document);
        Assert.Equal(created.Document,(await s.Records(3,created.Id)).Single().Document);
        await Assert.ThrowsAsync<InvalidOperationException>(()=>s.Save(1,3,
            new(created.Id,2,1,new(){[title]="Stale"},"Edit")));
        await using var db=NpgsqlDataSource.Create(Environment.GetEnvironmentVariable(Variable));
        using var service=new ArchiveService(DynamicMetadataTests.CreateContainer<ArchiveService>(),db);
        await service.Initialize(1);
        Assert.False(await service.HasDocument(3,id,Guid.NewGuid()));
        Assert.False(await service.HasDocument(2,folder.Id,shared.Document));
    });

    [DatabaseFact]
    public Task RecordIdentitySurvivesEditsAndRestoration() => Run(async s =>
    {
        var title = (await s.Definitions(3)).Single().Display.Id;
        ArchiveSession.Mutation create = new(null, 0, 1, new() { [title] = "Original" }, "Create");
        await Assert.ThrowsAsync<ArgumentException>(() => s.Save(1, 3, create with { Id = Guid.CreateVersion7() }));
        var saved = await s.Save(1, 3, create);
        Assert.Equal(7, saved.Id.Version);
        Assert.NotEqual(saved.Document, saved.Id);
        Assert.Empty(await s.Records(2, saved.Id));
        var edit = create with { Operation = "Edit", Id = saved.Id, Revision = 1, Values = new() { [title] = "Edited" } };
        foreach (var invalid in new Guid?[] { null, Guid.Empty, Guid.NewGuid() })
            await Assert.ThrowsAsync<ArgumentException>(() => s.Save(1, 3, edit with { Id = invalid }));
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.Save(999, 3, edit));
        await s.Save(1, 3, edit);
        await s.Save(1, 3, edit with { Operation = "Delete", Revision = 2 });
        var restored = await s.Save(1, 3, edit with { Operation = "Restore", Revision = 3, RestoreFrom = 1, Values = new() });
        Assert.Equal((saved.Id, saved.Document, 4), (restored.Id, restored.Document, restored.Revision));
    });

    [DatabaseFact]
    public async Task ProviderSupportsIndependentMappingNullTiesAndCancellation()
    {
        var config = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable(Variable));
        if (config.Host is not ("localhost" or "127.0.0.1") || !config.Database.StartsWith("jriapp_archive_"))
            throw new InvalidOperationException("Use an isolated local archive database.");
        await using var connection = new NpgsqlConnection(config.ConnectionString);
        await connection.OpenAsync();
        await using var tx = await connection.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
        IPageProvider provider = new RIAPP.DataService.PostgreSQL.PostgresPageProvider();
        PageMapping map = new("(VALUES (1,'a'),(2,'a'),(3,NULL),(4,NULL),(5,'b')) AS v(id,label)",
            "true", "v.id", "v.label", (name,_) => name switch
            {
                "Label" => ("v.label","text"),
                "Id" => ("v.id","integer"),
                _ => throw new ArgumentException("Unknown column")
            }, id => int.Parse(id));
        var request = new QueryRequest { pageSize = 2, pageCount = 1, isIncludeTotalCount = true };
        request.sortInfo.SortItems.Add(new() { fieldName="Label", sortOrder=SortOrder.ASC });
        Task<RowPage<int>> Read(SeekPoint boundary=null,bool back=false,CancellationToken cancel=default) =>
            provider.Read(connection, request, map, [], boundary, back, 0, r => r.GetInt32(0), cancel);
        var first = await Read();
        Assert.Equal(5,first.Total);
        Assert.True(first.More);
        Assert.Equal(new[]{1,2},first.Rows);
        Assert.Equal(new[]{5,3},(await Read(new("2","a"))).Rows);
        Assert.Equal(new[]{4},(await Read(new("3",null))).Rows);
        Assert.Equal(new[]{1,2},(await Read(new("5","b"),true)).Rows);
        Assert.Equal(new[]{2,5},(await Read(new("3",null),true)).Rows);
        request.filterInfo.FilterItems.Add(new() { fieldName="Label",values=["a' or true --"] });
        Assert.Empty((await Read()).Rows);
        request.filterInfo.FilterItems[0].values = ["A"];
        Assert.Equal(new[]{1,2},(await Read()).Rows);
        request.filterInfo.FilterItems[0].fieldName = "unknown";
        await Assert.ThrowsAsync<ArgumentException>(()=>Read());
        await Assert.ThrowsAnyAsync<OperationCanceledException>(()=>Read(cancel:new CancellationToken(true)));
        request.filterInfo.FilterItems.Clear();
        request.sortInfo.SortItems.Clear();
        map = map with {
            Source = "(VALUES (1,'a',1),(2,'a',1),(3,NULL,2),(4,NULL,NULL),(5,'b',2),(6,'a',NULL)) AS v(id,label,n)",
            Field = (name,_)=>name=="Label"?("v.label","text"):("v.n","integer"),
            Order = [("Label",false),("N",true)]
        };
        var sorted = new List<int>();
        await using(var check=new NpgsqlCommand($"SELECT id FROM {map.Source} ORDER BY v.label ASC, v.n DESC, v.id ASC",connection))
        await using(var reader=await check.ExecuteReaderAsync())
            while(await reader.ReadAsync())sorted.Add(reader.GetInt32(0));
        Task<RowPage<(int Id,string Value)>> Window(SeekPoint boundary=null,bool back=false) =>
            provider.Read(connection,request,map,[],boundary,back,0,r=>(r.GetInt32(0),r.GetString(2)),default);
        var window=await Window();
        for(int start=0; start<sorted.Count; start+=2)
        {
            Assert.Equal(sorted.Skip(start).Take(2),window.Rows.Select(x=>x.Id));
            if(start>0)
            {
                var previous=await Window(new(window.Rows[0].Id.ToString(),window.Rows[0].Value),true);
                Assert.Equal(sorted.Skip(start-2).Take(2),previous.Rows.Select(x=>x.Id));
            }
            if(window.More)window=await Window(new(window.Rows[^1].Id.ToString(),window.Rows[^1].Value));
        }
    }

    [DatabaseFact]
    public Task EndAndIdSeekRespectMembership() => Run(async s =>
    {
        await using var db = NpgsqlDataSource.Create(Environment.GetEnvironmentVariable(Variable));
        using var service = new ArchiveService(DynamicMetadataTests.CreateContainer<ArchiveService>(),db);
        await service.Initialize(1);
        var parent=(await s.Records(2)).OrderBy(x=>x.Id).First().Id;
        var expected=await s.Query("""
            SELECT target_id FROM "entity-data"."record-link" WHERE link_id=2 AND source_id=$1 AND NOT deleted ORDER BY target_id
            """,r=>r.GetGuid(0),parent);
        QueryRequest req = new() {dbSetName="Entity3", pageCount=1, pageSize=2, page=new(),
            metadataVersion=service.ServiceGetMetadata().metadataVersion, extensions=JsonSerializer.SerializeToElement(new {parent,link=2,last=true})};
        var end=await service.Page(req,null);
        Assert.Equal(expected.TakeLast(2),end.getResult().Select(x=>(Guid)x["Id"]));
        Assert.Null(end.page.next);
        Assert.NotNull(end.page.previous);
        req.page=new(end.page.previous,"backward");
        req.extensions=JsonSerializer.SerializeToElement(new {parent,link=2});
        var first=await service.Page(req,null);
        Assert.Equal(expected, first.getResult().Concat(end.getResult()).Select(x=>(Guid)x["Id"]));
        req.page=new(first.page.next,"forward");
        Assert.Equal(expected.TakeLast(2),(await service.Page(req,null)).getResult().Select(x=>(Guid)x["Id"]));
        req.page=new();
        var reference=end.getResult().Last()["Reference"].ToString();
        req.extensions=JsonSerializer.SerializeToElement(new {parent,link=2,anchor=expected.Last(),counts=true});
        var anchored=await service.Page(req,null);
        Assert.Equal(expected.Last(),Assert.Single(anchored.getResult())["Id"]);
        Assert.NotNull(anchored.page.previous);
        req.extensions=JsonSerializer.SerializeToElement(new {parent,link=2,match="equals",field="Reference",search=reference});
        Assert.Single((await service.Page(req,null)).getResult());
        req.extensions=JsonSerializer.SerializeToElement(new {parent,link=2,match="prefix",field="Reference",search="%_"});
        Assert.Empty((await service.Page(req,null)).getResult());
        req.extensions=JsonSerializer.SerializeToElement(new {parent,link=2,match="range",field="Reference",search="2027-01-02",through="2027-02-02"});
        await Assert.ThrowsAsync<ArgumentException>(()=>service.Page(req,null));
        req.extensions=JsonSerializer.SerializeToElement(new {parent,link=2,match="id",search=expected.Last().ToString()});
        Assert.Single((await service.Page(req,null)).getResult());
        req.extensions=JsonSerializer.SerializeToElement(new {parent,link=2,match="id",search=parent.ToString()});
        Assert.Empty((await service.Page(req,null)).getResult());
        req.page=new(end.page.previous,"backward");
        await Assert.ThrowsAsync<ArgumentException>(()=>service.Page(req,null));
        req.extensions=JsonSerializer.SerializeToElement(new {parent=(await s.Records(2)).Last().Id,link=2});
        await Assert.ThrowsAsync<ArgumentException>(()=>service.Page(req,null));
    });

    [DatabaseFact]
    public Task CalendarRangesAndLiteralTextUsePublishedTypes() => Run(async s =>
    {
        var metadata = (await s.Definitions(3)).Single().Metadata.DeepClone().AsArray();
        metadata[2]["dataType"]="DateTime";
        metadata[2].AsObject().Remove("maxLength");
        var definition = new ArchiveDefinition(1,"Probe",metadata.ToJsonString());
        var text=definition.Columns[0].Id;
        var date=definition.Columns[1].Id;
        var source = $"""
            (SELECT id,jsonb_build_object('{text}',title,'{date}',day) attributes FROM
            (VALUES (1,'100%_','2027-01-02T23:59:59'),(2,'100x','2027-01-02T00:00:00'),
            (3,'','2027-01-01T00:00:00'),(4,NULL,'2027-01-03T00:00:00')) v(id,title,day)) p
            """;
        async Task<List<int>> Read(ArchiveCondition filter)
        {
            List<object> args=[];
            var compiled=new ArchiveQuery(1,filter).Compile(definition,value=>{args.Add(value);return "$"+args.Count;});
            return await s.Query($"SELECT id FROM {source} WHERE {compiled.Predicate} ORDER BY id",r=>r.GetInt32(0),args.ToArray());
        }
        Assert.Equal(new[]{1},await Read(new(FieldId:text,Op:"contains",Value:"%_")));
        Assert.Equal(new[]{3},await Read(new(FieldId:text,Op:"eq",Value:"")));
        Assert.Equal(new[]{4},await Read(new(FieldId:text,Op:"null")));
        Assert.Equal(new[]{1,2,3},await Read(new(FieldId:date,Op:"between",Value:"2027-01-01",Through:"2027-01-02")));
        await Assert.ThrowsAsync<ArgumentException>(()=>Read(new(FieldId:date,Op:"eq",Value:"2027-02-29")));
    });

    [DatabaseFact]
    public Task NestedSearchAndCompositeSortRoundTrip() => Run(async s =>
    {
        await using var db = NpgsqlDataSource.Create(Environment.GetEnvironmentVariable(Variable));
        using var service = new ArchiveService(DynamicMetadataTests.CreateContainer<ArchiveService>(), db);
        await service.Initialize(1);
        var columns = (await s.Definitions(3)).Single().Columns;
        var title = columns[0].Id;
        var reference = columns[1].Id;
        var term = new ArchiveCondition(FieldId:title,Op:"contains",Value:"ДОГОВОР");
        var root = new ArchiveCondition("all",[term,new("any",[
            new(FieldId:reference,Op:"prefix",Value:"d-2027"),
            new(FieldId:reference,Op:"eq",Value:"D-17")])]);
        var advanced = new ArchiveQuery(1,root,[new(reference,true),new(title)]);
        QueryRequest request = new() {dbSetName="Entity3", pageCount=1, pageSize=3, page=new(),
            metadataVersion=service.ServiceGetMetadata().metadataVersion};
        void Set(ArchiveQuery query) => request.extensions=JsonSerializer.SerializeToElement(new {advanced=query},JsonSerializerOptions.Web);
        Set(advanced);
        var expected = await s.Query("""
            SELECT record_id FROM "entity-data"."store-current" WHERE entity_id=3 AND NOT deleted
            AND lower(attributes->>$1) LIKE '%договор%' AND (lower(attributes->>$2) LIKE 'd-2027%' OR attributes->>$2='D-17')
            ORDER BY lower(attributes->>$2) DESC, lower(attributes->>$1), record_id
            """, r=>r.GetGuid(0), title,reference);
        Assert.Equal(14,expected.Count);
        List<Guid> actual=[];
        var page=await service.Page(request,null);
        while(true)
        {
            actual.AddRange(page.getResult().Select(r=>(Guid)r["Id"]));
            if(page.page.next == null)break;
            Assert.True(actual.Count < 20);
            request.page=new(page.page.next,"forward");
            page=await service.Page(request,null);
        }
        Assert.Equal(expected,actual);
        while(page.page.previous != null)
        {
            request.page=new(page.page.previous,"backward");
            page=await service.Page(request,null);
            int lastPageSize=(actual.Count-1)%3+1;
            actual.RemoveRange(actual.Count-lastPageSize,lastPageSize);
            Assert.Equal(actual.TakeLast(3),page.getResult().Select(r=>(Guid)r["Id"]));
        }
        request.page=new(page.page.next,"forward");
        Set(advanced with { Root=term });
        await Assert.ThrowsAsync<ArgumentException>(()=>service.Page(request,null));
        request.page=new();
        foreach(var invalid in new ArchiveCondition[] {
            term with { FieldId=Guid.NewGuid().ToString() },term with {Op="unknown"},term with {Value=new string('x',513)},
            new("all",[new("all",[root])]),new("all",Enumerable.Repeat(term,21).ToArray()) })
        {
            Set(advanced with { Root=invalid });
            await Assert.ThrowsAsync<ArgumentException>(()=>service.Page(request,null));
        }
    });

    [DatabaseFact]
    public Task TypedEnvelopeMatchesLegacyAndRejectsCrossVersionRequests() => Run(async s =>
    {
        await using var db = NpgsqlDataSource.Create(Environment.GetEnvironmentVariable(Variable));
        using var service = new ArchiveService(DynamicMetadataTests.CreateContainer<ArchiveService>(), db);
        await service.Initialize(1);
        var meta = service.ServiceGetMetadata();
        Assert.Contains("queryPage",meta.capabilities);
        Assert.Contains(meta.associations,a=>a.childQuery=="ReadRows" && a.targetSet=="Entity3");
        QueryRequest request = new() {dbSetName="Entity3", pageCount=1, pageSize=3, isIncludeTotalCount=true};
        var legacy = await service.Page(request,"{}");
        request.metadataVersion = meta.metadataVersion;
        request.page = new();
        request.extensions = JsonSerializer.SerializeToElement(new { search="" });
        var typed = await service.Page(request,null);
        Assert.Equal(legacy.totalCount,typed.totalCount);
        Assert.Equal(JsonSerializer.Serialize(legacy.getResult()),JsonSerializer.Serialize(typed.getResult()));
        Assert.Equal(JsonSerializer.SerializeToNode(legacy.extraInfo)["next"]?.GetValue<string>(),typed.page.next);
        request.page = new(typed.page.next,"forward");
        var next = await service.Page(request,null);
        request.page = new(next.page.previous,"backward");
        Assert.Equal(typed.getResult().Select(x=>x["Id"]), (await service.Page(request,null)).getResult().Select(x=>x["Id"]));
        await Assert.ThrowsAsync<ArgumentException>(()=>service.Page(request,"{}"));
        request.extensions = JsonSerializer.SerializeToElement(new { generation=int.MaxValue });
        var expired = await Assert.ThrowsAsync<ArgumentException>(()=>service.Page(request,null));
        Assert.StartsWith("Page expired", expired.Message);
        request.extensions = JsonSerializer.SerializeToElement(new { wrong=true });
        await Assert.ThrowsAsync<ArgumentException>(()=>service.Page(request,null));
        request.metadataVersion = "outdated";
        await Assert.ThrowsAsync<InvalidOperationException>(()=>service.Page(request,null));
        Assert.Equal("SchemaConflict",service.CheckSchema(new ChangeSetRequest { metadataVersion="outdated" }).code);
        using var original = new ArchiveService(DynamicMetadataTests.CreateContainer<ArchiveService>(),db);
        await original.Initialize(1,3,1);
        Assert.NotEqual(meta.metadataVersion,original.MetadataVersion);
        Assert.Empty(original.ServiceGetMetadata().associations);
    });

    [DatabaseFact]
    public Task RelationshipPagingKeepsNumericEdgesAndUuidEndpoints() => Run(async s =>
    {
        await using var db = NpgsqlDataSource.Create(Environment.GetEnvironmentVariable(Variable));
        using var service = new ArchiveService(DynamicMetadataTests.CreateContainer<ArchiveService>(), db);
        await service.Initialize(1);
        service.GetMetadata();
        QueryRequest request = new() { dbSetName = "Link2", pageCount = 1, pageSize = 3 };
        var expected = await s.Query("""
            SELECT id FROM "entity-data"."record-link" WHERE link_id=2 AND NOT deleted ORDER BY id
            """, r => r.GetInt32(0));
        List<int> actual = [];
        string cursor = null;
        do
        {
            var page = await service.Page(request, JsonSerializer.Serialize(new { cursor }));
            foreach (var row in page.getResult())
            {
                actual.Add(Assert.IsType<int>(row["Id"]));
                Assert.IsType<Guid>(row["SourceId"]);
                Assert.IsType<Guid>(row["TargetId"]);
            }
            cursor = JsonSerializer.SerializeToNode(page.extraInfo)["next"]?.ToString();
        } while (cursor != null && actual.Count <= expected.Count);
        Assert.Equal(expected, actual);
        var shared = (await s.Query("""
            SELECT target_id FROM "entity-data"."record-link" WHERE link_id=2
            GROUP BY target_id HAVING count(*)=2
            """, r => r.GetGuid(0))).Single();
        request.dbSetName = "Entity2";
        var parents = await service.Page(request, JsonSerializer.Serialize(new { link = 2, parent = shared, incoming = true }));
        Assert.Equal(2, parents.getResult().Count());
        var junctionIds = new HashSet<int>();
        foreach (var parent in parents.getResult())
        {
            QueryRequest lookup = new() { dbSetName="Link2", pageCount=1, pageSize=2,
                page=new(), metadataVersion=service.MetadataVersion, extensions=JsonSerializer.SerializeToElement(new {}) };
            lookup.filterInfo.FilterItems.Add(new(){fieldName="SourceId",values=[parent["Id"].ToString()]});
            lookup.filterInfo.FilterItems.Add(new(){fieldName="TargetId",values=[shared.ToString()]});
            var junction = Assert.Single((await service.Page(lookup,null)).getResult());
            Assert.True(junctionIds.Add((int)junction["Id"]));
            Assert.True((int)junction["Revision"]>0);
        }
        Assert.False(await service.HasDocument(3, shared, Guid.NewGuid()));
        Assert.Throws<ArgumentException>(() => ArchiveSession.RecordKey(Guid.Empty));
    });

    [DatabaseFact]
    public Task ScanResumesAndReplaysEarlierKeysWithoutMovingCheckpoint() => Run(async s =>
    {
        var schema = (await s.Definitions(2)).Single();
        var original = (await s.Records(2)).First();
        async Task Copy(int count, string prefix) => await s.Execute("""
            WITH added AS (
                INSERT INTO "entity-data".store(entity_id,id)
                SELECT 2, ($1 || lpad(i::text,12,'0'))::uuid FROM generate_series(1,$2) i RETURNING id
            )
            INSERT INTO "entity-data"."store-version"(entity_id,record_id,revision,schema_revision,attributes,document_id,operation)
            SELECT 2,id,1,1,$3::jsonb,gen_random_uuid(),'Create' FROM added
            """, prefix, count, original.Attributes.ToJsonString());
        await Copy(501, "01910000-0000-7000-8000-");
        var draft = await s.SaveDraft(new(2, schema.Name, 2, 1, Guid.Empty, schema.Metadata));
        var job = JsonSerializer.SerializeToNode(await s.Job(2, "start", draft.Token));
        var generation = job["generation"].GetValue<int>();
        async Task<Guid> Position() => (await s.Query("""
            SELECT checkpoint FROM "entity-data".jobs WHERE entity_id=2
            """, r => r.GetGuid(0))).Single();
        await s.Scan(2, generation, null, false, draft.Token);
        var boundary = await Position();
        await s.Job(2, "cancel", draft.Token);
        await Assert.ThrowsAsync<InvalidOperationException>(()=>s.Job(2,"cancel",draft.Token));
        await Assert.ThrowsAsync<InvalidOperationException>(()=>s.Job(2,"resume",Guid.NewGuid()));
        await Copy(1, "01800000-0000-7000-8000-");
        await s.Save(1, 2, new(original.Id, 1, 1, new() { [schema.Display.Id] = "Replay" }, "Edit"));
        await s.Job(2, "resume", draft.Token);
        await Assert.ThrowsAsync<InvalidOperationException>(()=>s.Job(2,"resume",draft.Token));
        await s.Scan(2, generation, await Position(), false, draft.Token);
        Assert.Equal(boundary, await Position());
        await s.Scan(2, generation, boundary, false, draft.Token);
        await s.Scan(2, generation, await Position(), false, draft.Token);
        await s.Finish(2, generation, false, draft.Token, true);
        var preview = JsonSerializer.SerializeToNode(await s.Preview(2));
        await s.Preview(2, new(1, draft.Token, preview["preview"].GetValue<long>(), 0));
        Assert.Equal(510, await s.Number("""
            SELECT count(*) FROM "entity-data"."store-current" WHERE entity_id=2 AND generation=$1
            """, generation));
        Assert.Equal(2, await s.Number("""
            SELECT revision FROM "entity-data"."store-current" WHERE entity_id=2 AND generation=$1 AND record_id=$2
            """, generation, original.Id));
    });

    [DatabaseFact]
    public Task RepairCanActivateAnEmptyEntity() => Run(async s =>
    {
        var entity = await s.Number("""
            INSERT INTO "entity-schema".entity(name,entity_type_id,published_revision)
            VALUES ('Empty',3,1) RETURNING id
            """);
        await s.Execute("""
            INSERT INTO "entity-schema"."entity-version"(entity_id,revision,name,entity_type_id,fields)
            SELECT $1,1,'Empty',3,fields FROM "entity-schema"."entity-version" WHERE entity_id=3 AND revision=1
            """, entity);
        var job = JsonSerializer.SerializeToNode(await s.Job(entity, "repair", Guid.Empty));
        var generation = job["generation"].GetValue<int>();
        await s.Scan(entity, generation, null, true, Guid.Empty);
        await s.Finish(entity, generation, true, Guid.Empty, true);
        Assert.Equal(generation, await s.Number("""SELECT generation FROM "entity-schema".entity WHERE id=$1""", entity));
    });

    [DatabaseFact]
    public Task SortedPagesRoundTripAndRejectChangedCriteria() => Run(async s =>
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
            var last = await service.Page(request, JsonSerializer.Serialize(new {
                cursor = JsonSerializer.SerializeToNode(second.extraInfo)["next"].ToString()
            }));
            var expected = await s.Query("""
                SELECT p.record_id FROM "entity-data"."store-current" p
                JOIN "entity-schema"."entity-version" v ON v.entity_id=p.entity_id AND v.revision=p.published
                WHERE p.entity_id=3 ORDER BY lower(p.attributes->>(v.fields->2->>'fieldId')),p.record_id
                """, r => r.GetGuid(0));
            if (direction == SortOrder.DESC) expected.Reverse();
            Assert.Equal(expected, first.getResult().Concat(second.getResult()).Concat(last.getResult())
                .Select(row => Assert.IsType<Guid>(row["Id"])));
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
        await using var db = NpgsqlDataSource.Create(Environment.GetEnvironmentVariable(Variable));
        using var service = new ArchiveService(DynamicMetadataTests.CreateContainer<ArchiveService>(), db);
        await service.Initialize(1);
        var submitted = service.MetadataVersion;
        await service.VerifyWriteVersion(s, submitted);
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
                var checkpoint=(await s.Query("""SELECT checkpoint FROM "entity-data".jobs WHERE entity_id=2""", r=>r.IsDBNull(0)?(Guid?)null:r.GetGuid(0))).Single();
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
        await Assert.ThrowsAsync<InvalidOperationException>(() => service.VerifyWriteVersion(s, submitted));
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
        var before=first["page"].AsArray().Last()["entry"]["change"].GetValue<long>();
        var seek=JsonSerializer.SerializeToNode(await s.History(1,2,record.Id,0,before,true));
        Assert.True(JsonNode.DeepEquals(last["page"][0]["entry"],seek["page"][0]["entry"]));
        Assert.Empty(seek["page"][0]["edges"].AsArray());
        Assert.False(last["more"].GetValue<bool>());
        Assert.Equal(record.Revision, Assert.Single(last["page"].AsArray())["entry"]["revision"].GetValue<int>());
    });

    [DatabaseFact]
    public Task MovingAnEdgeLeavesAnEventWithoutRevivingTheOldEndpoint() => Run(async s =>
    {
        var edge = (await s.Query("""
            SELECT link_id,id,source_id,target_id,revision FROM "entity-data"."record-link"
            WHERE source_type=2 AND target_type=3 AND NOT deleted ORDER BY id LIMIT 1
            """, r => (Link: r.GetInt32(0), Id: r.GetInt32(1), Parent: r.GetGuid(2),
                Child: r.GetGuid(3), Revision: r.GetInt32(4)))).Single();
        Guid nextParent = (await s.Records(2)).Last().Id;
        await s.Edge(1, edge.Link, edge.Id, edge.Revision, nextParent, edge.Child, false);
        var page = JsonSerializer.SerializeToNode(await s.History(1, 2, edge.Parent, 0))["page"].AsArray();
        foreach(var parent in new[]{edge.Parent,nextParent}){
            var lazy=JsonSerializer.SerializeToNode(await s.History(1,2,parent,0,null,true))["page"].AsArray();
            var old=JsonSerializer.SerializeToNode(await s.History(1,2,parent,0))["page"].AsArray();
            Assert.Equal(old.Select(x=>x["entry"].ToString()),lazy.Select(x=>x["entry"].ToString()));
            Assert.All(lazy,x=>Assert.Empty(x["edges"].AsArray()));
        }
        bool IncludesChild(JsonNode row) => row["edges"].AsArray().Any(e =>
            e["relation"].ToString() == "contains" && e["id"].GetValue<Guid>() == edge.Child);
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
            """, r => (Link: r.GetInt32(0), Id: r.GetInt32(1), Parent: r.GetGuid(2), Child: r.GetGuid(3), Revision: r.GetInt32(4)));
        var shared = edges.GroupBy(e => e.Child).Single(g => g.Count() == 2).First();
        var creator = (await s.Query("""
            SELECT target_id FROM "entity-data"."record-link"
            WHERE source_type=3 AND target_type=1 AND source_id=$1 AND NOT deleted
            """, r=>r.GetGuid(0), shared.Child)).Single();
        var employee = (await s.Records(1, creator)).Single();
        var name = (await s.Definitions(1)).Single().Display.Id;
        await s.Save(1, 1, new(employee.Id, employee.Revision, 1, new() { [name] = "Updated employee" }, "Edit"));
        await s.Edge(1, shared.Link, shared.Id, shared.Revision, Guid.Empty, Guid.Empty, true);
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.Edge(1, shared.Link, shared.Id, shared.Revision, Guid.Empty, Guid.Empty, true));
        var page = JsonSerializer.SerializeToNode(await s.History(1, 3, shared.Child, 0))["page"].AsArray();
        int Parents(JsonNode row) => row["edges"].AsArray().Count(e => !e["outgoing"].GetValue<bool>());
        Assert.Equal(1, Parents(page.First()));
        Assert.Equal(2, Parents(page.Last()));
        Assert.Contains("Updated employee", page.First().ToJsonString());
        Assert.Contains(page.Last()["edges"].AsArray(), e => e["label"].ToString() == employee.Attributes[name].ToString());
        Assert.DoesNotContain("Updated employee", page.Last().ToJsonString());
    });
}
