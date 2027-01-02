using Npgsql;
using RIAPP.DataService.Annotations;
using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Threading;
using System.Linq;

namespace RIAppDemo.BLL.DataServices.Archive;

internal sealed class ArchiveValidationException(string field, string message) : ArgumentException(message)
{
    public string Field { get; } = field;
}

/// <summary>Coordinates request-scoped reads and atomic JRIAPP change sets for the catalog and dynamic records.</summary>
public abstract class ArchiveDomain(IServiceContainer container, NpgsqlDataSource database, IArchiveNotifier notifier) : BaseDomainService(container)
{
    /// <summary>Supplies pooled connections shared by archive requests and the projection worker.</summary>
    protected NpgsqlDataSource Database => database;
    /// <summary>Propagates HTTP request cancellation to database calls.</summary>
    public CancellationToken Cancellation { get; set; }
    /// <summary>Holds mutations in handler order until the entire change set can be committed.</summary>
    private readonly List<Pending> pending = [];
    private Pending currentWrite;
    protected virtual Task VerifyWrite(ArchiveSession session) => Task.CompletedTask;

    protected override ErrorInfo DescribeError(Exception error, string message)
    {
        var code = error switch
        {
            OperationCanceledException => "Cancelled",
            _ when message.StartsWith("SchemaConflict") => "SchemaConflict",
            _ when message.StartsWith("RecordConflict") || message.StartsWith("LinkConflict") => "RecordConflict",
            _ when message.StartsWith("Page expired") => "StaleCursor",
            _ => "Validation"
        };
        return new ErrorInfo(error is PostgresException ? "Archive operation failed." : message, error.GetType().Name)
        {
            code = code, set = currentWrite?.Set, rowKey = currentWrite?.Row.GetValueOrDefault("Id")?.ToString(),
            fieldPath = (error as ArchiveValidationException)?.Field,
            revision = currentWrite?.Row.GetValueOrDefault("Revision") as int?
        };
    }
    /// <summary>Distinguishes insert defaults from update and deletion semantics.</summary>
    internal enum Change { Insert, Update, Delete }
    /// <summary>Retains the submitted field flags and original values alongside the bound row.</summary>
    internal record Pending(string Set, Expando Row, Change Operation, ValuesList Values)
    {
        /// <summary>Reads the numeric key of a catalog or relationship row.</summary>
        public int Id => Convert.ToInt32(Row.GetValueOrDefault("Id"));
        /// <summary>Requires a positive revision from the insert value or the original value on updates and deletes.</summary>
        public int Token(string field = "Revision")
        {
            var value = Values.SingleOrDefault(v => v.fieldName == field);
            if (!int.TryParse(Operation == Change.Insert ? value?.val : value?.orig, out int version) || version < 1)
                throw new InvalidOperationException($"RecordConflict: {Set} #{Row.GetValueOrDefault("Id")} missing {field}.");
            return version;
        }
        /// <summary>Distinguishes omitted fields from explicit edits, including clearing an optional value.</summary>
        public bool Changed(string field) => Values.Any(v => v.fieldName == field &&
            ((v.flags & (int)ValueFlags.Changed) != 0 || Operation == Change.Insert && v.val != null));
    }
    /// <summary>Checks that the response can carry a unique key before queuing the mutation.</summary>
    internal void Stage(Pending change)
    {
        // JRIAPP needs the key slot to serialize a generated key after commit.
        if (change.Values.Count(v => v.fieldName == "Id") != 1 ||
            change.Values.GroupBy(v => v.fieldName).Any(group => group.Count() > 1))
            throw new ArgumentException("Supply Id exactly once and omit duplicate fields.");
        if (pending.Count >= 20) throw new ArgumentException("Submit at most 20 archive rows at once.");
        pending.Add(change);
    }
    /// <summary>Provides the materialized read path for small catalog sets.</summary>
    internal abstract Task<List<Expando>> Read(string set);
    /// <summary>Applies one staged change and copies generated values into the response row.</summary>
    internal abstract Task Write(ArchiveSession session, Pending change);

    /// <summary>Opens a connection for the duration of a read and propagates request cancellation.</summary>
    protected async Task<T> ReadWith<T>(Func<ArchiveSession, Task<T>> read)
    {
        await using var connection = await Database.OpenConnectionAsync(Cancellation);
        return await read(new ArchiveSession(connection, Cancellation));
    }

    /// <summary>Runs a serialized archive transaction attributed to the demo principal.</summary>
    protected async Task<T> Commit<T>(Func<ArchiveSession, Task<T>> write)
    {
        var result = await ArchiveSession.Transaction(Database, "Demo: " + (User.Identity?.Name ?? "anonymous"), Cancellation, write);
        if (notifier != null) await notifier.NotifyAsync();
        return result;
    }

    /// <summary>Commits staged operations together and translates common database constraints into editing errors.</summary>
    protected override async Task ExecuteChangeSet()
    {
        try
        {
            await Commit(async session =>
            {
                await VerifyWrite(session);
                foreach (var change in pending)
                {
                    currentWrite = change;
                    await Write(session, change);
                }
                return true;
            });
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            throw new InvalidOperationException("Check the selected endpoints or remove dependent links and records first.");
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw new InvalidOperationException("This name or relationship already exists.");
        }
    }

    /// <summary>Describes the generated integer key of a catalog or relationship row.</summary>
    protected static Field Key() => new()
    {
        fieldName = "Id", dataType = DataType.Integer, isPrimaryKey = 1,
        isNullable = false, isAutoGenerated = true, isReadOnly = true
    };

    /// <summary>Defines a non-nullable catalog or relationship field.</summary>
    protected static Field Required(string name, DataType type = DataType.Integer) =>
        new() { fieldName = name, dataType = type, isNullable = false };

    /// <summary>Registers dictionary-backed rows and enables server paging for the dynamic archive service.</summary>
    protected static void AddSet<T>(DesignTimeMetadata metadata, string name, FieldsList fields) where T : ArchiveDomain
    {
        DbSetInfo set = new(name, fields) { enablePaging = typeof(T) == typeof(ArchiveService) };
        set.SetEntityType(typeof(Expando));
        set.SetHandlerType(typeof(ArchiveManager<T>));
        metadata.DbSets.Add(set);
    }

    /// <summary>Describes a server-managed value whose original representation travels back with edits.</summary>
    protected static Field TokenField(string name, bool onInsert = false, DataType type = DataType.Integer) =>
        new() { fieldName = name, dataType = type, isNullable = false, isReadOnly = true,
            isNeedOriginal = true, isAutoGenerated = true, allowClientDefault = onInsert };
}

/// <summary>Adapts JRIAPP query and mutation callbacks to the archive domain service.</summary>
public class ArchiveManager<T> : BaseDataManager<T, Expando> where T : ArchiveDomain
{
    /// <summary>Routes record and link queries to PostgreSQL and filters the small static catalog in memory.</summary>
    [Query]
    public async Task<QueryResult<Expando>> ReadRows(string scope = null)
    {
        if (DataService is ArchiveService archive) return await archive.Page(CurrentQueryInfo,scope);
        string name = CurrentQueryInfo.dbSetName;
        return DynamicQueryHelper.Query(await DataService.Read(name), CurrentQueryInfo,
            DataService.GetMetadata().DbSets[name], ServiceContainer.DataHelper);
    }

    /// <summary>Identifies the set owning the current row when several sets share this handler.</summary>
    private string Set => RequestContext.CurrentRowInfo.GetDbSetInfo().dbSetName;
    /// <summary>Captures the current row's submission flags before the handler advances to another row.</summary>
    private void Stage(Expando row, ArchiveDomain.Change change) =>
        DataService.Stage(new(Set, row, change, RequestContext.CurrentRowInfo.values));
    /// <summary>Stages a new row so generated keys can be returned after the change set succeeds.</summary>
    public void Insert(Expando row) => Stage(row, ArchiveDomain.Change.Insert);
    /// <summary>Preserves the original revision for conflict detection during commit.</summary>
    public void Update(Expando row) => Stage(row, ArchiveDomain.Change.Update);
    /// <summary>Stages removal for the domain's dependency and revision checks.</summary>
    public void Delete(Expando row) => Stage(row, ArchiveDomain.Change.Delete);
}
