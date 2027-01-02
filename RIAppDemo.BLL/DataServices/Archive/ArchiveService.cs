using Npgsql;
using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;

namespace RIAppDemo.BLL.DataServices.Archive;

/// <summary>Builds the dynamic record and relationship sets visible to one navigation request.</summary>
public partial class ArchiveService(IServiceContainer container, NpgsqlDataSource database, IArchiveNotifier notifier = null)
    : ArchiveDomain(container, database, notifier)
{
    /// <summary>Selects the navigation whose root and active relationships define the visible entities.</summary>
    public int NavigationId { get; set; }
    /// <summary>Disables type-wide caching because navigations and historical revisions have different fields.</summary>
    protected override bool ShareMetadata => false;
    protected override string[] Capabilities => ["collections", "queryPage", "typedExtensions", "lazyAssociations", "structuredErrors"];
    private string version;
    public override string MetadataVersion => version;
    /// <summary>Pairs a stable entity identity with the definition selected for this request.</summary>
    private record Entity(int Id, ArchiveDefinition Definition);
    /// <summary>Identifies the source and target sets of a relationship definition.</summary>
    private record Link(int Id, int Source, int Target);
    /// <summary>Resolves JRIAPP record set names to their definitions during queries and saves.</summary>
    private readonly Dictionary<string, Entity> entities = [];
    /// <summary>Maps junction set names to the permitted relationship endpoints.</summary>
    private readonly Dictionary<string, Link> links = [];

    /// <summary>Adds record tokens, junction sets and endpoint associations to the selected business fields.</summary>
    protected override DesignTimeMetadata GetDesignTimeMetadata(bool isDraft, List<Type> dataServiceEntityTypes = null)
    {
        DesignTimeMetadata model = new();
        foreach (var (id,definition) in definitions)
        {
            string set = $"Entity{id}";
            entities[set] = new(id,definition);
            FieldsList columns = new(definition.Fields)
            {
                TokenField("DocumentId",false,DataType.String), TokenField("Revision"), TokenField("SchemaRevision",true),
                TokenField("StoredSchema"), TokenField("UpgradeStatus",false,DataType.String)
            };
            AddSet<ArchiveService>(model, set, columns);
        }
        foreach (var (set,link) in links)
        {
            AddSet<ArchiveService>(model, set, [Key(), Required("SourceId",DataType.Guid), Required("TargetId",DataType.Guid), TokenField("Revision")]);
            Associate(model, set, "Source", link.Source, link.Target);
            Associate(model, set, "Target", link.Target, link.Source);
        }
        return model;
    }

    /// <summary>Connects one side of a junction set to its record set through the generated primary key.</summary>
    private static void Associate(DesignTimeMetadata model, string set, string role, int type, int target)
    {
        Association association = new()
        {
            name = set + role, parentDbSetName = $"Entity{type}", childDbSetName = set,
            childQuery = "ReadRows", targetSet = $"Entity{target}", direction = role == "Source" ? "outgoing" : "incoming",
            childToParentName = role, parentToChildrenName = $"_{set}{role}"
        };
        association.fieldRels.Add(new FieldRel { parentField = "Id", childField = role + "Id" });
        model.Associations.Add(association);
    }

    /// <summary>Holds definitions loaded before JRIAPP builds the request's dynamic metadata.</summary>
    private readonly Dictionary<int,ArchiveDefinition> definitions = [];
    /// <summary>Identifies the entity in a read-only historical context. Zero selects live data.</summary>
    public int HistoricalEntity { get; private set; }
    /// <summary>Selects the published definition used to interpret historical attributes.</summary>
    public int HistoricalSchema { get; private set; }

    // Detect stale names before JRIAPP tries to bind them to the new field list.
    // The transaction checks the schema again under the archive lock.
    /// <summary>Rejects stale form submissions before JRIAPP binds names that may have changed.</summary>
    public ErrorInfo CheckSchema(ChangeSetRequest request)
    {
        if (request.metadataVersion != null && request.metadataVersion != version)
            return new ErrorInfo("SchemaConflict: refresh the form and review your draft.", "SchemaConflict") { code = "SchemaConflict" };
        foreach (var set in request.dbSets)
        {
            if (links.ContainsKey(set.dbSetName)) continue;
            foreach (var row in set.rows)
            {
                var token = row.values.FirstOrDefault(v => v.fieldName == "SchemaRevision");
                var expected = row.changeType == ChangeType.Added ? token?.val : token?.orig;
                if (!int.TryParse(expected, out int revision) ||
                    !definitions.Any(d => $"Entity{d.Key}" == set.dbSetName && d.Value.Revision == revision))
                    return new ErrorInfo($"SchemaConflict: {set.dbSetName} #{row.clientKey}. Reload and compare your draft.", "SchemaConflict")
                        { code = "SchemaConflict", set = set.dbSetName, rowKey = row.clientKey, fieldPath = "SchemaRevision" };
            }
        }
        return null;
    }

    /// <summary>Checks navigation membership before continuing an event's list of historical links.</summary>
    public Task<List<object>> HistoricalEdges(int entity,Guid id,long change,int after) =>
        ReadWith(async s=>{
            await s.EnsureVisible(NavigationId,entity);
            return await s.HistoricalEdges(NavigationId,entity,id,change,after);
        });

    /// <summary>Reads a page of record and relationship changes for the active navigation.</summary>
    public Task<object> History(int entity,Guid id,int offset,long? before=null,bool lazy=false) =>
        ReadWith(s => s.History(NavigationId,entity,id,offset,before,lazy));

    /// <summary>Projects one snapshot for correction or restore, or pages the correction and deletion queues.</summary>
    public Task<List<object>> Inspect(int entity,bool deleted,Guid? id,int revision,Guid? after=null,string search="",int link=0,Guid? parent=null,bool incoming=false) =>
        ReadWith(async s =>
        {
            await s.EnsureVisible(NavigationId,entity);
            if (id==null) return await Queue(s,entity,deleted,after,search,link,parent,incoming);
            var versions = await s.Definitions(entity);
            var result = new List<object>();
            foreach (var row in await s.Records(entity,id,revision,deleted))
            {
                var projected = ArchiveDefinition.Project(versions,row.Schema,row.Attributes);
                var display = versions.Single(v=>v.Revision==row.Schema).Display;
                result.Add(new { row.Id,row.Revision,row.Schema,row.Deleted, published=versions[^1].Revision,
                    label=row.Attributes[display.Id]?.ToString(),projected.Values,projected.Issues });
            }
            return result;
        });

    /// <summary>Checks for duplicate records and commits up to twenty upgrades or restores as one batch.</summary>
    public Task<List<ArchiveSession.Saved>> Upgrade(int entity, ArchiveSession.Mutation[] batch) =>
        Commit(async s =>
        {
            if (HistoricalEntity!=0 || batch.Length is <1 or >20 || batch.Select(x=>x.Id).Distinct().Count()!=batch.Length)
                throw new ArgumentException("Select between one and twenty distinct current records.");
            List<ArchiveSession.Saved> result = [];
            foreach (var input in batch)
            {
                if (input.Id==null || input.Operation is not ("Upgrade" or "Restore") || input.Values==null)
                    throw new ArgumentException("Invalid upgrade request.");
                result.Add(await s.Save(NavigationId,entity,input));
            }
            return result;
        });

    /// <summary>Resolves the visible published definitions or a single historical form before metadata is requested.</summary>
    public async Task Initialize(int navigation, int entity = 0, int schema = 0)
    {
        NavigationId = navigation;
        HistoricalEntity = entity;
        HistoricalSchema = schema;
        version = await ReadWith(session => Describe(session, navigation, entity, schema, true));
    }

    protected override Task VerifyWrite(ArchiveSession session) =>
        VerifyWriteVersion(session, RequestContext.Current.CurrentChangeSet.metadataVersion);

    internal async Task VerifyWriteVersion(ArchiveSession session, string submittedVersion)
    {
        if (HistoricalEntity != 0 || submittedVersion != null &&
            submittedVersion != await Describe(session, NavigationId, 0, 0, false))
            throw new InvalidOperationException("SchemaConflict: refresh the form and review your draft.");
    }

    private async Task<string> Describe(ArchiveSession session, int navigation, int entity, int schema, bool initialize)
    {
        if (entity > 0) await session.EnsureVisible(navigation,entity);
        var results = await session.Query("""
            SELECT e.id,v.revision,v.name,v.fields::text
            FROM "entity-schema".entity e JOIN "entity-schema"."entity-version" v ON v.entity_id=e.id
            JOIN "entity-schema".navigation n ON n.id=$1 AND NOT n.retired
            WHERE NOT e.retired AND v.revision=CASE WHEN $2=0 THEN e.published_revision ELSE $3 END
                AND (($2>0 AND e.id=$2) OR ($2=0 AND (n.root_id=e.id OR EXISTS
                    (SELECT FROM "entity-schema"."entity-link" l WHERE l.navigation_id=n.id
                    AND NOT l.retired AND e.id IN (l.source_id,l.target_id)))))
            ORDER BY e.id
            """, r => new { id=r.GetInt32(0), revision=r.GetInt32(1), name=r.GetString(2), fields=r.GetString(3) },navigation,entity,schema);
        if (results.Count == 0) throw new ArgumentException("Unknown archive context or schema.");
        var edges = await session.Query("""
            SELECT id,source_id,target_id,relation,revision FROM "entity-schema"."entity-link"
            WHERE navigation_id=$1 AND NOT retired AND $2=0 ORDER BY id
            """,r => new { link = new Link(r.GetInt32(0),r.GetInt32(1),r.GetInt32(2)), relation=r.GetString(3),revision=r.GetInt32(4) },navigation,entity);
        if (initialize)
        {
            foreach (var row in results)
                definitions.Add(row.id,new ArchiveDefinition(row.revision,row.name,row.fields));
            foreach (var link in edges.Select(e => e.link))
                links.Add($"Link{link.Id}",link);
        }
        var principal = ServiceContainer.GetService<RIAPP.DataService.Core.Security.IUserProvider>()?.User;
        var scope = JsonSerializer.Serialize(new { navigation, entity, schema,
            claims = principal?.Claims.Select(c => new { c.Type, c.Value, c.Issuer }) });
        return MetadataHelper.InternDescriptor(GetType(), scope, JsonSerializer.Serialize(new { results, edges })).Version;
    }

    /// <summary>Checks that the supplied UUID still belongs to the current revision of a visible, undeleted record.</summary>
    public Task<bool> HasDocument(int typeId, Guid id, Guid documentId) => ReadWith(async session =>
        definitions.ContainsKey(typeId) && await session.Number("""
            SELECT 1 FROM "entity-data".store s JOIN "entity-data"."store-version" v ON v.record_id=s.id
            AND v.entity_id=s.entity_id AND v.revision=s.revision
            WHERE s.entity_id=$1 AND s.id=$2 AND NOT s.deleted AND v.document_id=$3
            """,typeId,id,documentId)==1);

    /// <summary>Rejects full-set reads so dynamic requests must use the bounded query path.</summary>
    internal override Task<List<Expando>> Read(string set) =>
        throw new InvalidOperationException("Use a bounded archive page.");

    /// <summary>Maps changed names to stable field IDs or updates a junction row, then returns the saved revision.</summary>
    internal override async Task Write(ArchiveSession session, Pending change)
    {
        if (HistoricalEntity != 0) throw new InvalidOperationException("Historical contexts are read-only.");
        var row = change.Row;
        if (links.TryGetValue(change.Set,out var link))
        {
            await session.EnsureVisible(NavigationId,link.Source);
            int revision = change.Operation == Change.Insert ? 0 : change.Token();
            var result = await session.Edge(NavigationId,link.Id,change.Id,revision,
                (Guid)(row.GetValueOrDefault("SourceId") ?? Guid.Empty),(Guid)(row.GetValueOrDefault("TargetId") ?? Guid.Empty),
                change.Operation==Change.Delete);
            row["Id"]=result.Id;
            row["Revision"]=result.Revision;
            return;
        }
        var entity = entities[change.Set];
        JsonObject values = new();
        foreach (var col in entity.Definition.Columns.Where(c => change.Changed(c.Field.fieldName)))
            values[col.Id] = JsonSerializer.SerializeToNode(row.GetValueOrDefault(col.Field.fieldName));
        var key = change.Values.Single(v => v.fieldName == "Id");
        if (change.Operation == Change.Insert && (key.val != null || key.orig != null) ||
            key.orig != null && key.val != null && key.val != key.orig)
            throw new ArgumentException("Record IDs are assigned once by the server.");
        Guid? recordId = change.Operation == Change.Insert ? null : (Guid)row["Id"];
        var input = new ArchiveSession.Mutation(recordId,change.Operation==Change.Insert ? 0 : change.Token(),
            change.Token("SchemaRevision"),values,change.Operation switch
            {
                Change.Insert => "Create", Change.Delete => "Delete", _ => "Edit"
            });
        var resultRow = await session.Save(NavigationId,entity.Id,input);
        row["Id"]=resultRow.Id;
        row["Revision"]=resultRow.Revision;
        row["DocumentId"]=resultRow.Document.ToString();
        row["StoredSchema"]=resultRow.Schema;
        row["UpgradeStatus"]="Current";
    }
}
