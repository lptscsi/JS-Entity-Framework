using Npgsql;
using RIAPP.DataService.Annotations;
using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace RIAppDemo.BLL.DataServices.Archive;

/// <summary>Manages the static catalog and draft lifecycle independently of any dynamic navigation.</summary>
public class ArchiveSchemaService(IServiceContainer container, NpgsqlDataSource database, IArchiveNotifier notifier = null)
    : ArchiveDomain(container, database, notifier)
{
    /// <summary>Reads worker status without taking the archive write lock and serializes job control commands.</summary>
    public Task<object> Job(int entity,string action,Guid expected) => action=="status" ?
        ReadWith(s=>s.Job(entity,action,expected)):Commit(s=>s.Job(entity,action,expected));
    public Task<object> Diagnostics(int after) => ReadWith<object>(async s=>
    {
        var jobs=await s.Query("""
            SELECT e.id,e.name,e.generation,j.generation,j.stage,j.processed,j.total,j.checkpoint,j.heartbeat,
                j.started,j.token,j.repair,j.error IS NOT NULL,d.entity_id IS NOT NULL,
                (SELECT count(*) FROM "entity-data".pending p WHERE p.generation=j.generation)
            FROM "entity-schema".entity e LEFT JOIN "entity-data".jobs j ON e.id=j.entity_id
            LEFT JOIN "entity-schema".draft d ON d.entity_id=e.id
            WHERE e.id>$1 AND NOT e.retired ORDER BY e.id LIMIT 11
            """,r=>new {
                entity=r.GetInt32(0),name=r.GetString(1),active=r.GetInt32(2),
                generation=r.IsDBNull(3)?(int?)null:r.GetInt32(3),stage=r.IsDBNull(4)?"Idle":r.GetString(4),
                processed=r.IsDBNull(5)?0:r.GetInt32(5),total=r.IsDBNull(6)?0:r.GetInt32(6),
                checkpoint=r.IsDBNull(7)?(Guid?)null:r.GetGuid(7),
                heartbeat=r.IsDBNull(8)?(DateTime?)null:r.GetDateTime(8),
                started=r.IsDBNull(9)?(DateTime?)null:r.GetDateTime(9),
                token=r.IsDBNull(10)?(Guid?)null:r.GetGuid(10),repair=!r.IsDBNull(11)&&r.GetBoolean(11),
                error=r.GetBoolean(12)?"Projection failed. Review the draft and database configuration.":null,
                draft=r.GetBoolean(13),pending=r.GetInt64(14)
            },after);
        var maintenance=await s.Query("""
            SELECT 'Collection counts',checkpoint,ready FROM "entity-data".collection_state
            UNION ALL SELECT 'Endpoint history',checkpoint,ready FROM "entity-data".endpoint_progress
            """,r=>new {name=r.GetString(0),checkpoint=r.GetInt32(1),ready=r.GetBoolean(2)});
        return new {jobs=jobs.Take(10),more=jobs.Count>10,maintenance};
    });

    /// <summary>Checks whether the schema designer can offer substring indexes.</summary>
    public Task<bool> Trigram()=>ReadWith(s=>s.Trigram());
    /// <summary>Lists the unpublished forms available to the schema designer.</summary>
    public Task<List<ArchiveSession.Draft>> Drafts() => ReadWith(s => s.Drafts());
    /// <summary>Returns all published definitions for an entity in conversion order.</summary>
    public Task<List<ArchiveDefinition>> Versions(int entity) => ReadWith(s => s.Definitions(entity));
    /// <summary>Validates the draft against the latest edit token and reserves an identity for a new entity.</summary>
    public Task<ArchiveSession.Draft> SaveDraft(ArchiveSession.Draft draft) => Commit(s => s.SaveDraft(draft));
    /// <summary>Removes the specified draft and retires its pending projection work.</summary>
    public Task<bool> Discard(int entity, Guid token) => Commit(s => s.Discard(entity, token));
    /// <summary>Reads a consistent preview or publishes it under the same lock used by record writers.</summary>
    public Task<object> Preview(int entity, ArchiveSession.Confirm confirm = null) =>
        Commit(s => s.Preview(entity, confirm));

    /// <summary>Defines a fixed catalog contract that remains usable before the first dynamic form is published.</summary>
    protected override DesignTimeMetadata GetDesignTimeMetadata(bool isDraft, List<Type> dataServiceEntityTypes = null)
    {
        DesignTimeMetadata model = new();
        AddSet<ArchiveSchemaService>(model, "EntityType", [Key(), Required("Name", DataType.String)]);
        model.DbSets.Last().SetHandlerType(typeof(EntityTypeManager));
        AddSet<ArchiveSchemaService>(model, "Entity", [Key(), Required("Name", DataType.String),
            Required("EntityTypeId"), Required("Fields", DataType.String), TokenField("SchemaRevision")]);
        AddSet<ArchiveSchemaService>(model, "Navigation", [Key(), Required("Name", DataType.String), Required("RootId"), TokenField("Revision")]);
        AddSet<ArchiveSchemaService>(model, "EntityLink", [Key(), Required("NavigationId"), Required("SourceId"),
            Required("Relation", DataType.String), Required("TargetId"), TokenField("Revision"),
            new Field { fieldName="InverseRelation", dataType=DataType.String, isNullable=true }]);
        model.DbSets.Last().SetHandlerType(typeof(EntityLinkManager));
        return model;
    }

    /// <summary>Loads static catalog rows while excluding retired entities and relationships.</summary>
    internal override Task<List<Expando>> Read(string set) => ReadWith(session => set switch
    {
        "EntityType" => session.Query("""SELECT id,name FROM "entity-schema"."entity-type" ORDER BY id""",
            r => new Expando { ["Id"] = r.GetInt32(0), ["Name"] = r.GetString(1) }),
        "Entity" => session.Query("""
            SELECT e.id,e.name,e.entity_type_id,v.fields::text,v.revision
            FROM "entity-schema".entity e JOIN "entity-schema"."entity-version" v
              ON v.entity_id=e.id AND v.revision=e.published_revision WHERE NOT e.retired ORDER BY e.id
            """, r => new Expando { ["Id"] = r.GetInt32(0), ["Name"] = r.GetString(1),
                ["EntityTypeId"] = r.GetInt32(2), ["Fields"] = r.GetString(3), ["SchemaRevision"] = r.GetInt32(4) }),
        "Navigation" => session.Query("""SELECT id,name,root_id,revision FROM "entity-schema".navigation WHERE NOT retired ORDER BY id""",
            r => new Expando { ["Id"] = r.GetInt32(0), ["Name"] = r.GetString(1), ["RootId"] = r.GetInt32(2), ["Revision"] = r.GetInt32(3) }),
        "EntityLink" => session.Query("""
            SELECT id,navigation_id,source_id,relation,target_id,revision,inverse_relation FROM "entity-schema"."entity-link" WHERE NOT retired ORDER BY id
            """, r => new Expando { ["Id"] = r.GetInt32(0), ["NavigationId"] = r.GetInt32(1),
                ["SourceId"] = r.GetInt32(2), ["Relation"] = r.GetString(3), ["TargetId"] = r.GetInt32(4), ["Revision"] = r.GetInt32(5),
                ["InverseRelation"] = r.IsDBNull(6) ? null : r.GetString(6) }),
        _ => throw new ArgumentException("Unknown schema set.")
    });

    internal static string NormalizeInverse(string value)
    {
        if (value == null) return null;
        if (value.Any(c => char.IsControl(c) || c is '\u2028' or '\u2029'))
            throw new ArchiveValidationException("InverseRelation","Use a single line without control characters.");
        var name = value.Trim();
        if (name.EnumerateRunes().Count() > 128)
            throw new ArchiveValidationException("InverseRelation","Use at most 128 characters.");
        return name.Length == 0 ? null : name;
    }

    /// <summary>Validates the generated key, reserved names, supported scalar types and constraint syntax.</summary>
    internal static FieldsList ParseFields(string json)
    {
        var fields = JsonSerializer.Deserialize<FieldsList>(json);
        if (fields == null || fields.Count < 2 || fields[0] is not
            { fieldName: "Id", dataType: DataType.Guid, isPrimaryKey: 1, isAutoGenerated: true, isReadOnly: true, isNullable: false })
            throw new ArgumentException("Provide the generated Id key and at least one data field.");

        HashSet<string> names = new(StringComparer.OrdinalIgnoreCase) { "Id", "DocumentId", "Revision", "SchemaRevision", "StoredSchema", "UpgradeStatus", "constructor", "prototype", "toString", "valueOf" };
        foreach (Field field in fields.Skip(1))
        {
            if (field == null || !Regex.IsMatch(field.fieldName ?? "", "^[A-Za-z][A-Za-z0-9_]{0,62}$") || !names.Add(field.fieldName))
                throw new ArgumentException("Use unique field names starting with a letter.");
            if (field.dataType is not (DataType.String or DataType.Integer or DataType.Decimal or DataType.Bool or DataType.Date or DataType.DateTime)
                || field.fieldType != FieldType.None || field.isPrimaryKey != 0 || field.isAutoGenerated || field.isReadOnly)
                throw new ArgumentException("Use editable scalar fields after Id.");
            if (!string.IsNullOrEmpty(field.regex))
                _ = new Regex(field.regex, RegexOptions.NonBacktracking);
            if (!string.IsNullOrEmpty(field.range) && field.range.Split(',').Length != 2)
                throw new ArgumentException("Use min,max for ranges.");
        }
        return fields;
    }

    /// <summary>Applies catalog changes with revision checks and retires replaced relationships to preserve history.</summary>
    internal override async Task Write(ArchiveSession session, Pending change)
    {
        var row = change.Row;
        int id = change.Id;
        int KeyOf(string key) => Convert.ToInt32(row[key]);
        string Text(string key) => (row[key] as string)?.Trim() ?? "";
        bool insert = change.Operation == Change.Insert;
        bool remove = change.Operation == Change.Delete;
        if (change.Set == "Entity")
        {
            if (!remove) throw new InvalidOperationException("Use a draft to change an entity.");
            if (await session.Number("""
                UPDATE "entity-schema".entity SET retired=true WHERE id=$1 AND published_revision=$2 AND NOT retired
                AND NOT EXISTS (SELECT FROM "entity-data".store WHERE entity_id=$1 AND NOT deleted)
                AND NOT EXISTS (SELECT FROM "entity-schema".navigation WHERE root_id=$1 AND NOT retired)
                AND NOT EXISTS (SELECT FROM "entity-schema"."entity-link" WHERE $1 IN (source_id,target_id) AND NOT retired)
                AND NOT EXISTS (SELECT FROM "entity-schema".draft WHERE entity_id=$1)
                RETURNING id
                """,id,change.Token("SchemaRevision"))==0)
                throw new InvalidOperationException("SchemaConflict: refresh or remove dependent records, drafts and links.");
            return;
        }

        int expected = insert ? 0 : change.Token();
        if (change.Set == "Navigation")
        {
            if (insert)
                id = await session.Number("""
                    INSERT INTO "entity-schema".navigation(name,root_id)
                    SELECT $1,id FROM "entity-schema".entity WHERE id=$2 AND NOT retired AND published_revision IS NOT NULL RETURNING id
                    """,Text("Name"),KeyOf("RootId"));
            else if (remove)
                id = await session.Number("""
                    UPDATE "entity-schema".navigation SET retired=true,revision=revision+1
                    WHERE id=$1 AND revision=$2 AND NOT retired AND NOT EXISTS
                      (SELECT FROM "entity-schema"."entity-link" WHERE navigation_id=$1 AND NOT retired) RETURNING id
                    """,id,expected);
            else
                id = await session.Number("""
                    UPDATE "entity-schema".navigation SET name=$3,root_id=$4,revision=revision+1
                    WHERE id=$1 AND revision=$2 AND NOT retired AND EXISTS
                      (SELECT FROM "entity-schema".entity WHERE id=$4 AND NOT retired AND published_revision IS NOT NULL) RETURNING id
                    """,id,expected,Text("Name"),KeyOf("RootId"));
        }
        else if (change.Set == "EntityLink")
        {
            string inverse = change.Changed("InverseRelation")
                ? NormalizeInverse(row.GetValueOrDefault("InverseRelation") as string) : null;
            if (!insert && !remove)
            {
                var existing = (await session.Query("""
                    SELECT navigation_id,source_id,relation,target_id,inverse_relation
                    FROM "entity-schema"."entity-link" WHERE id=$1 AND revision=$2 AND NOT retired FOR UPDATE
                    """, r => new { Navigation=r.GetInt32(0), Source=r.GetInt32(1), Relation=r.GetString(2),
                        Target=r.GetInt32(3), Inverse=r.IsDBNull(4)?null:r.GetString(4) },id,expected)).SingleOrDefault()
                    ?? throw new InvalidOperationException("SchemaConflict: refresh the relationship and compare your draft.");
                if (!change.Changed("InverseRelation")) inverse = existing.Inverse;
                if (existing.Navigation==KeyOf("NavigationId") && existing.Source==KeyOf("SourceId") &&
                    existing.Target==KeyOf("TargetId") && existing.Relation==Text("Relation"))
                {
                    if (existing.Inverse!=inverse)
                        expected=await session.Number("""
                            UPDATE "entity-schema"."entity-link" SET inverse_relation=$2,revision=revision+1
                            WHERE id=$1 RETURNING revision
                            """,id,inverse);
                    row["InverseRelation"]=inverse;
                    row["Revision"]=expected;
                    return;
                }
            }
            if (!insert)
            {
                id = await session.Number("""
                    UPDATE "entity-schema"."entity-link" SET retired=true,revision=revision+1
                    WHERE id=$1 AND revision=$2 AND NOT retired AND NOT EXISTS
                      (SELECT FROM "entity-data"."record-link" WHERE link_id=$1 AND NOT deleted) RETURNING id
                    """,id,expected);
                if (id==0) throw new InvalidOperationException("SchemaConflict: refresh or remove active links before replacing a relationship.");
            }
            if (!remove)
            {
                id = await session.Number("""
                    INSERT INTO "entity-schema"."entity-link"(navigation_id,source_id,relation,target_id,inverse_relation)
                    SELECT n.id,s.id,$3,t.id,$5 FROM "entity-schema".navigation n,"entity-schema".entity s,"entity-schema".entity t
                    WHERE n.id=$1 AND s.id=$2 AND t.id=$4 AND NOT (n.retired OR s.retired OR t.retired)
                      AND s.published_revision IS NOT NULL AND t.published_revision IS NOT NULL RETURNING id
                    """,KeyOf("NavigationId"),KeyOf("SourceId"),Text("Relation"),KeyOf("TargetId"),inverse);
                row["InverseRelation"]=inverse;
                expected = 0;
            }
        }
        else throw new InvalidOperationException("Read-only catalog.");
        if (id==0) throw new InvalidOperationException("SchemaConflict: refresh the catalog and check dependencies.");
        row["Id"] = id;
        row["Revision"] = expected+1;
    }
}

public sealed class EntityLinkManager : ArchiveManager<ArchiveSchemaService>
{
    // The metadata scanner registers methods declared directly on the handler.
    [Query]
    public new Task<QueryResult<Expando>> ReadRows(string scope=null) => base.ReadRows(scope);
    public new void Insert(Expando row) => base.Insert(row);
    public new void Update(Expando row) => base.Update(row);
    public new void Delete(Expando row) => base.Delete(row);

    [Refresh]
    public async Task<Expando> RefreshLink(RefreshRequest request)
    {
        var id = Convert.ToInt32(request.rowInfo.GetPKValues(ServiceContainer.DataHelper).Single());
        return (await DataService.Read("EntityLink")).SingleOrDefault(row => (int)row["Id"] == id);
    }
}

/// <summary>Exposes the fixed user, folder and document categories through a query-only handler.</summary>
public class EntityTypeManager : BaseDataManager<ArchiveSchemaService, Expando>
{
    /// <summary>Applies catalog filters and ordering to the three fixed entity types.</summary>
    [Query]
    public async Task<QueryResult<Expando>> ReadRows() =>
        DynamicQueryHelper.Query(await DataService.Read("EntityType"), CurrentQueryInfo,
            DataService.GetMetadata().DbSets["EntityType"], ServiceContainer.DataHelper);
}
