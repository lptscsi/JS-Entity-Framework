using Npgsql;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace RIAppDemo.BLL.DataServices.Archive;

/// <summary>Executes archive operations on a caller-owned PostgreSQL connection with a shared cancellation token.</summary>
public sealed partial class ArchiveSession(NpgsqlConnection connection, CancellationToken token)
{
    /// <summary>Checks the UUID version and RFC variant before using a permanent record key.</summary>
    public static Guid RecordKey(Guid id) =>
        id.Version == 7 && (id.Variant & 12) == 8 ? id : throw new ArgumentException("Expected a UUIDv7 record ID.");

    /// <summary>Serializes archive mutations and records the actor for all snapshots in the transaction.</summary>
    internal static async Task<T> Transaction<T>(NpgsqlDataSource db, string actor, CancellationToken cancellation,
        Func<ArchiveSession, Task<T>> work)
    {
        await using var conn = await db.OpenConnectionAsync(cancellation);
        await using var transaction = await conn.BeginTransactionAsync(cancellation);
        ArchiveSession session = new(conn, cancellation);
        await session.Execute("SELECT pg_advisory_xact_lock(20270101),set_config('archive.actor',$1,true)", actor);
        var result = await work(session);
        await transaction.CommitAsync(cancellation);
        return result;
    }

    /// <summary>Binds positional SQL parameters in argument order, mapping missing values to database nulls.</summary>
    private NpgsqlCommand Command(string sql, object[] args)
    {
        var cmd = new NpgsqlCommand(sql, connection);
        foreach (var arg in args) cmd.Parameters.Add(new NpgsqlParameter { Value = arg ?? DBNull.Value });
        return cmd;
    }

    /// <summary>Runs an archive statement that does not return application data.</summary>
    internal async Task Execute(string sql, params object[] args)
    {
        await using var command = Command(sql, args);
        await command.ExecuteNonQueryAsync(token);
    }

    /// <summary>Materializes the selected rows before releasing the reader. Callers must bound large result sets.</summary>
    internal async Task<List<T>> Query<T>(string sql, Func<NpgsqlDataReader,T> read, params object[] args)
    {
        await using var command = Command(sql, args);
        await using var reader = await command.ExecuteReaderAsync(token);
        List<T> rows = [];
        while (await reader.ReadAsync(token)) rows.Add(read(reader));
        return rows;
    }

    /// <summary>Reads an integer scalar, treating an empty result or SQL null as zero.</summary>
    internal async Task<int> Number(string sql, params object[] args)
    {
        await using var cmd = Command(sql, args);
        var value = await cmd.ExecuteScalarAsync(token);
        return value is null or DBNull ? 0 : Convert.ToInt32(value);
    }

    /// <summary>Loads the complete published conversion chain in ascending revision order.</summary>
    internal Task<List<ArchiveDefinition>> Definitions(int entity) => Query("""
        SELECT revision,name,fields::text FROM "entity-schema"."entity-version"
        WHERE entity_id=$1 ORDER BY revision
        """, r => new ArchiveDefinition(r.GetInt32(0),r.GetString(1),r.GetString(2)), entity);

    /// <summary>Pairs immutable stored attributes and their schema revision with the current deletion flag.</summary>
    public record Snapshot(Guid Id, int Revision, int Schema, Guid Document, JsonObject Attributes, bool Deleted);

    /// <summary>
    /// Reads a specific snapshot or the current revision when revision is zero. An omitted ID selects all
    /// records with the requested deletion state.
    /// </summary>
    internal Task<List<Snapshot>> Records(int entity, Guid? id = null, int revision = 0, bool deleted = false) => Query("""
        SELECT s.id,v.revision,v.schema_revision,v.document_id,v.attributes::text,s.deleted
        FROM "entity-data".store s JOIN "entity-data"."store-version" v ON v.entity_id=s.entity_id AND v.record_id=s.id
          AND v.revision=CASE WHEN $3=0 THEN s.revision ELSE $3 END
        WHERE s.entity_id=$1 AND ($2::uuid IS NULL OR s.id=$2) AND ($2 IS NOT NULL OR s.deleted=$4) ORDER BY s.id
        """, r => new Snapshot(r.GetGuid(0),r.GetInt32(1),r.GetInt32(2),r.GetGuid(3),
            JsonNode.Parse(r.GetString(4)).AsObject(),r.GetBoolean(5)), entity,id,revision,deleted);

    /// <summary>Rejects unpublished or retired entities and entities outside the active navigation.</summary>
    internal async Task EnsureVisible(int nav,int entity)
    {
        if (await Number("""
            SELECT n.id FROM "entity-schema".navigation n JOIN "entity-schema".entity e ON e.id=$2
            WHERE n.id=$1 AND NOT n.retired AND NOT e.retired AND e.published_revision IS NOT NULL AND
            (n.root_id=e.id OR EXISTS (SELECT FROM "entity-schema"."entity-link" l
            WHERE l.navigation_id=n.id AND NOT l.retired AND e.id IN (l.source_id,l.target_id)))
            """, nav,entity) == 0) throw new InvalidOperationException("SchemaConflict: entity outside this context.");
    }

    /// <summary>Carries expected record and schema revisions, field-ID corrections and an optional restore source.</summary>
    public record Mutation(Guid? Id, int Revision, int Schema, JsonObject Values, string Operation, int RestoreFrom = 0);
    /// <summary>Reports the resulting revision and document reference. Changed is false for an idempotent write.</summary>
    public record Saved(Guid Id,int Revision,int Schema,Guid Document,bool Changed);

    /// <summary>
    /// Checks visibility and revisions, merges supplied values and updates history and the active projection
    /// within the caller's transaction.
    /// </summary>
    internal async Task<Saved> Save(int nav,int entity, Mutation input, Guid? attachment = null)
    {
        await EnsureVisible(nav,entity);
        var versions = await Definitions(entity);
        int target = versions[^1].Revision;
        if (target != input.Schema) throw new InvalidOperationException($"SchemaConflict: entity {entity} now uses schema {target}.");
        bool creating = input.Operation == "Create";
        bool deleting = input.Operation == "Delete";
        bool restoring = input.Operation == "Restore";
        if (creating && input.Id.HasValue) throw new ArgumentException("The server assigns record IDs.");
        Guid id = creating ? Guid.CreateVersion7() : RecordKey(input.Id.GetValueOrDefault());
        Snapshot old = creating ? null : (await Records(entity,id)).SingleOrDefault();
        if (!creating && (old == null || old.Revision != input.Revision || (old.Deleted && !restoring)))
            throw new InvalidOperationException($"RecordConflict: entity {entity}, record {id}. Reload and compare your draft.");
        var source = old;
        if (restoring)
        {
            if (input.RestoreFrom <= 0) throw new ArgumentException("Choose a revision.");
            source = (await Records(entity,id,input.RestoreFrom)).SingleOrDefault()
                ?? throw new ArgumentException("Unknown source revision.");
        }
        var values = source?.Attributes ?? new JsonObject();
        int schema = source?.Schema ?? target;
        if (deleting)
        {
            if (await Number("""
                SELECT 1 FROM "entity-data"."record-link" WHERE NOT deleted AND
                ((source_type=$1 AND source_id=$2) OR (target_type=$1 AND target_id=$2)) LIMIT 1
                """, entity,id) != 0) throw new InvalidOperationException("Remove active relationships first.");
        }
        else
        {
            if (input.Values.Any(p => !versions[^1].Columns.Any(c => c.Id == p.Key)))
                throw new ArgumentException("Unknown field identifier.");
            var before = ArchiveDefinition.Project(versions,schema,values);
            if (input.Operation == "Upgrade" && schema == target)
                return new(id,old.Revision,old.Schema,old.Document,false);
            if (input.Operation=="Upgrade" && input.Values.Any(p=>!before.Issues.Any(i=>i.FieldId==p.Key)))
                throw new ArgumentException("Only fields that require correction can be changed during an upgrade.");
            var projection = input.Values.Count==0 ? before : ArchiveDefinition.Project(versions,schema,values,input.Values);
            if (projection.Issues.Count > 0)
                throw new ArchiveValidationException(projection.Issues.First().Name,
                    string.Join(", ",projection.Issues.Select(i => i.Name+" "+i.Reason)));
            if (attachment == null && !creating && !restoring && input.Operation != "Upgrade" &&
                JsonNode.DeepEquals(before.Values,projection.Values))
                return new(id,old.Revision,old.Schema,old.Document,false);
            values = projection.Values;
            schema = target;
        }
        int revision = creating ? 1 : input.Revision+1;
        if (creating)
            await Execute("""INSERT INTO "entity-data".store(entity_id,id) VALUES ($1,$2)""",entity,id);
        else if (await Number("""
            UPDATE "entity-data".store SET revision=revision+1, deleted=$4
            WHERE entity_id=$1 AND id=$2 AND revision=$3 AND deleted=$5 RETURNING revision
            """,entity,id,input.Revision,deleting,old.Deleted) != revision)
            throw new InvalidOperationException($"RecordConflict: entity {entity}, record {id}.");
        Guid document = attachment ?? source?.Document ?? Guid.NewGuid();
        await Execute("""
            INSERT INTO "entity-data"."store-version"
                (entity_id,record_id,revision,schema_revision,attributes,document_id,operation,restored_from)
            VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,nullif($8,0))
            """,entity,id,revision,schema,values.ToJsonString(),document,input.Operation,input.RestoreFrom);
        var generation=await Number("""SELECT generation FROM "entity-schema".entity WHERE id=$1""",entity);
        await StoreProjection(entity,generation,versions,[new Snapshot(id,revision,schema,document,values,deleting)]);
        return new(id,revision,schema,document,true);
    }
}
