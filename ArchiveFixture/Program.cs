using Npgsql;
using RIAppDemo.BLL.DataServices.Archive;
using System.Text.Json;
using System.Text.RegularExpressions;

if (args.Length is <1 or >2 || !Regex.IsMatch(args[0], @"\Ajriapp_archive_demo_[0-9]+\z"))
    throw new ArgumentException("Expected disposable fixture name");
var config = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("JRIAPP_FIXTURE_CONNECTION"))
    { Database = args[0], Host = "127.0.0.1", Port = 5432 };
await using var db = NpgsqlDataSource.Create(config.ConnectionString);
using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(2));
var token = timeout.Token;
Guid Key(int n) => Guid.Parse($"01900000-0000-7000-8000-{n:D12}");
Task<T> Write<T>(Func<ArchiveSession, Task<T>> action) =>
    ArchiveSession.Transaction(db, "Presenter", token, action);
async Task Drain()
{
    while (await ArchiveSession.Work(db, token)) token.ThrowIfCancellationRequested();
}

if (args.Length==2)
{
    if(args[1] is not ("Verify" or "Materialize" or "Orphans"))throw new ArgumentException("Unknown command.");
    await Write(async s=>
    {
        var run=Guid.Parse(Environment.GetEnvironmentVariable("JRIAPP_FIXTURE_RUN"));
        if(await s.Number("""
            SELECT count(*) FROM public.archive_fixture f,pg_control_system() c
            WHERE f.server_id=c.system_identifier AND f.target=current_database()
            AND f.db_oid=(SELECT oid FROM pg_database WHERE datname=current_database())
            AND f.run_id=$1
            """,run)!=1)throw new InvalidOperationException("Fixture mismatch.");
        var root=Path.Combine(Path.GetFullPath("Application/App_Data/Archive"),args[0],run.ToString("D"));
        var files=new LocalArchiveDocuments(root);
        if(args[1]=="Orphans")
        {
            var known=(await s.Query("""SELECT document_id FROM "entity-data".document_file""",r=>r.GetGuid(0))).ToHashSet();
            foreach(var entry in files.Inventory().Where(x=>x.Staged || !known.Contains(x.Id)))
                Console.WriteLine($"Unreferenced {entry.Id}, staged={entry.Staged}");
        }
        else await Samples.Materialize(s,files,args[1]=="Verify",token);
        return true;
    });
    return;
}

var draft = await Write(async s =>
{
    if (await s.Number("""
        SELECT count(*) FROM public.archive_fixture f,pg_control_system() c
        WHERE f.server_id=c.system_identifier AND f.target=current_database()
        AND f.db_oid=(SELECT oid FROM pg_database WHERE datname=current_database())
        AND f.profile='Business' AND NOT f.ready AND f.run_id=$1
        """, Guid.Parse(Environment.GetEnvironmentVariable("JRIAPP_FIXTURE_RUN"))) != 1)
        throw new InvalidOperationException("Stale fixture");

    await s.Execute("""INSERT INTO "entity-schema".navigation(name,root_id) VALUES('Invoice review',5)""");
    var invoice = (await s.Definitions(5)).Single();
    var fields = invoice.Metadata.DeepClone().AsArray();
    var reference = fields[2]["fieldId"].GetValue<string>();
    await s.Save(1,5,new(Key(49),1,1,new(){[reference]=null},"Edit"));
    fields[1]["fieldName"]="Subject";
    fields[2]["isNullable"]=false;
    var change = await s.SaveDraft(new(5,invoice.Name,3,1,Guid.Empty,fields));
    await s.Job(5,"start",change.Token);
    return change;
});
await Drain();
await Write(async s =>
{
    var preview = JsonSerializer.SerializeToNode(await s.Preview(5));
    await s.Preview(5,new(1,draft.Token,preview["preview"].GetValue<long>(),preview["affected"].GetValue<int>()));
    await s.Save(1,5,new(Key(50),1,2,new(),"Upgrade"));
    var contract = (await s.Definitions(3)).Single();
    await s.Save(1,3,new(Key(17),1,1,new(){[contract.Display.Id]="Revised contract"},"Edit"));

    // Free one generated contract and reserve two live edges for a cycle.
    var edges = await s.Query("""
        SELECT id,revision FROM "entity-data"."record-link" WHERE target_id=$1 ORDER BY id
        """,r=>(id:r.GetInt32(0),revision:r.GetInt32(1)),Key(5000));
    foreach (var edge in edges)
        await s.Edge(1,2,edge.id,edge.revision,default,default,true);
    await s.Save(1,3,new(Key(5000),1,1,new(),"Delete"));
    var link = await s.Number("""
        INSERT INTO "entity-schema"."entity-link"(navigation_id,source_id,relation,inverse_relation,target_id)
        VALUES(1,3,'References','Referenced by',3) RETURNING id
        """);
    await s.Edge(1,link,0,0,Key(16),Key(17),false);
    await s.Edge(1,link,0,0,Key(17),Key(16),false);
    for (int i=2;i<edges.Count;i++)
        await s.Edge(1,2,0,0,Key(14),Key(73+i),false);
    return true;
});
await Write(s=>s.Save(1,3,new(Key(17),2,1,new(),"Restore",1)));
await Drain();
