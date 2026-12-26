using Microsoft.Extensions.Logging.Abstractions;
using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using RIAppDemo.BLL.DataServices;
using RIAppDemo.BLL.Models;
using RIAppDemo.BLL.Utils;
using RIAppDemo.BLL.Validators;
using System.Text.Json;
using Xunit;

namespace RIAPP.DataService.Tests;

public class DynamicMetadataTests
{
    private sealed class Serializer : ISerializer
    {
        public object DeSerialize(string input, Type targetType) => JsonSerializer.Deserialize(input, targetType);
        public string Serialize(object obj) => JsonSerializer.Serialize(obj);
        public Task SerializeAsync<T>(T obj, Stream stream) => JsonSerializer.SerializeAsync(stream, obj);
    }

    private sealed class Provider(params object[] services) : IServiceProvider
    {
        public object GetService(Type type) => services.FirstOrDefault(type.IsInstanceOfType);
    }

    private sealed class PathService(string dataDirectory) : IPathService
    {
        public string AppRoot => "";
        public string DataDirectory => dataDirectory;
        public string ConfigFolder => "";
    }

    private sealed class MutableService(IServiceContainer container) : BaseDomainService(container)
    {
        public static string FieldName = "First";

        protected override DesignTimeMetadata GetDesignTimeMetadata(bool isDraft, List<Type> dataServiceEntityTypes = null)
        {
            DesignTimeMetadata metadata = new();
            FieldsList fields =
            [
                new Field { fieldName = FieldName, dataType = DataType.String, isPrimaryKey = 1, isNullable = false }
            ];
            DbSetInfo info = new("Items", fields);
            info.SetEntityType(typeof(Expando));
            metadata.DbSets.Add(info);
            return metadata;
        }

        protected override Task ExecuteChangeSet() => Task.CompletedTask;
    }

    private static ServiceContainer<T> CreateContainer<T>() where T : BaseDomainService
    {
        Serializer serializer = new();
        ValueConverter<T> converter = new(serializer);
        DataHelper<T> helper = new(serializer, converter);
        return new ServiceContainer<T>(new Provider(converter, helper), serializer);
    }

    private static DynamicStore CreateStore(string dataDirectory = null)
    {
        return new DynamicStore(new PathService(dataDirectory), NullLogger<DynamicStore>.Instance);
    }

    private static DynamicDataService CreateDynamicService(DynamicStore store)
    {
        MetadataHelper.ClearMetadataCache(typeof(DynamicDataService));
        return new DynamicDataService(
            CreateContainer<DynamicDataService>(),
            store,
            NullLogger<DynamicDataService>.Instance);
    }

    private static (DbSetInfo info, Expando[] rows) QueryData()
    {
        TestService service = new();
        IDataHelper helper = service.ServiceContainer.DataHelper;
        FieldsList fields =
        [
            new Field { fieldName = "Id", dataType = DataType.Integer, isPrimaryKey = 1, isNullable = false },
            new Field { fieldName = "Name", dataType = DataType.String, isNullable = false, maxLength = 50 },
            new Field { fieldName = "Quantity", dataType = DataType.Integer, isNullable = false },
            new Field { fieldName = "Price", dataType = DataType.Decimal, isNullable = true },
            new Field { fieldName = "Active", dataType = DataType.Bool, isNullable = false },
            new Field { fieldName = "LaunchDate", dataType = DataType.Date, isNullable = true }
        ];
        fields.Initialize(helper);
        DbSetInfo info = new("DynamicItem", fields);
        info.SetEntityType(typeof(Expando));
        info.enablePaging = true;
        info.pageSize = 50;

        Expando Row(int id, string name, int qty, decimal? price, bool active, DateTime? date) => new()
        {
            ["Id"] = id,
            ["Name"] = name,
            ["Quantity"] = qty,
            ["Price"] = price,
            ["Active"] = active,
            ["LaunchDate"] = date
        };
        Expando[] rows =
        [
            Row(1, "Alpha", 5, 10.5m, true, new DateTime(2024, 1, 15)),
            Row(2, "Beta", 2, 99.9m, false, null),
            Row(3, "Gamma", 8, 1.25m, true, new DateTime(2024, 6, 1))
        ];
        return (info, rows);
    }

    private static QueryResult<Expando> RunQuery(
        DbSetInfo info,
        Expando[] rows,
        Action<QueryRequest> configure = null)
    {
        TestService service = new();
        QueryRequest request = new() { pageSize = 10, pageCount = 1, pageIndex = 0 };
        request.SetDbSetInfo(info);
        configure?.Invoke(request);
        return DynamicQueryHelper.Query(rows, request, info, service.ServiceContainer.DataHelper);
    }

    [Fact]
    public void ClearMetadataCacheRebuildsMetadata()
    {
        MetadataHelper.ClearAllMetadataCaches();
        MutableService.FieldName = "First";
        using MutableService service = new(CreateContainer<MutableService>());

        MetadataResult first = service.ServiceGetMetadata();
        Assert.Equal("First", first.dbSets.Single().fieldInfos.Single().fieldName);

        MutableService.FieldName = "Second";
        MetadataResult cached = service.ServiceGetMetadata();
        Assert.Equal("First", cached.dbSets.Single().fieldInfos.Single().fieldName);

        MetadataHelper.ClearMetadataCache(typeof(MutableService));
        MetadataResult rebuilt = service.ServiceGetMetadata();
        Assert.Equal("Second", rebuilt.dbSets.Single().fieldInfos.Single().fieldName);

        Assert.Throws<ArgumentNullException>(() => MetadataHelper.ClearMetadataCache(null));
    }

    [Fact]
    public void StoreSeedsSchemaAndRows()
    {
        DynamicStore store = CreateStore();
        IReadOnlyList<DynamicFieldInfo> schema = store.GetSchema();
        Assert.Equal(["Name", "Quantity", "Price", "Active", "LaunchDate"], schema.Select(f => f.Name));
        List<Expando> rows = store.GetRows();
        Assert.Equal(8, rows.Count);
        Assert.Equal("Alpha Widget", rows[0]["Name"]);
        Assert.Equal(12, rows[0]["Quantity"]);
        Assert.Equal(19.99m, rows[0]["Price"]);
        Assert.Equal(true, rows[0]["Active"]);
        Assert.Equal(new DateTime(2024, 1, 15), rows[0]["LaunchDate"]);
        Assert.Null(rows[2]["LaunchDate"]);
        Assert.Equal(1, rows[0][DynamicStore.IdField]);
        Assert.IsType<DateTime>(rows[0][DynamicStore.ModifiedDateField]);
    }

    [Fact]
    public void StoreSchemaMutationsValidateAndBackfill()
    {
        DynamicStore store = CreateStore();

        store.AddField(new DynamicFieldInfo { Name = "Notes", DataType = "String", IsNullable = true, MaxLength = 200 });
        store.AddField(new DynamicFieldInfo { Name = "Stock", DataType = "Integer", IsNullable = false });
        store.AddField(new DynamicFieldInfo { Name = "ReleasedAt", DataType = "DateTime", IsNullable = true });
        List<Expando> rows = store.GetRows();
        Assert.All(rows, row =>
        {
            Assert.True(row.ContainsKey("Notes"));
            Assert.Null(row["Notes"]);
            Assert.Equal(0, row["Stock"]);
            Assert.Null(row["ReleasedAt"]);
        });

        DomainServiceException duplicate = Assert.Throws<DomainServiceException>(
            () => store.AddField(new DynamicFieldInfo { Name = "notes", DataType = "String" }));
        Assert.Contains("already exists", duplicate.Message);
        Assert.Throws<DomainServiceException>(
            () => store.AddField(new DynamicFieldInfo { Name = "Id", DataType = "String" }));
        Assert.Throws<DomainServiceException>(
            () => store.AddField(new DynamicFieldInfo { Name = "1Bad", DataType = "String" }));
        Assert.Throws<DomainServiceException>(
            () => store.AddField(new DynamicFieldInfo { Name = "BadType", DataType = "Complex" }));
        Assert.Throws<DomainServiceException>(
            () => store.AddField(new DynamicFieldInfo { Name = "BadRange", DataType = "Integer", Range = "x," }));
        Assert.Throws<DomainServiceException>(
            () => store.AddField(new DynamicFieldInfo { Name = "BadRegex", DataType = "String", Regex = "[" }));

        store.RemoveField("Notes");
        Assert.DoesNotContain(store.GetSchema(), f => f.Name == "Notes");
        Assert.All(store.GetRows(), row => Assert.False(row.ContainsKey("Notes")));
        Assert.Throws<DomainServiceException>(() => store.RemoveField("Id"));
        Assert.Throws<DomainServiceException>(() => store.RemoveField("Missing"));

        store.ResetSchema();
        Assert.Equal(["Name", "Quantity", "Price", "Active", "LaunchDate"], store.GetSchema().Select(f => f.Name));
        Assert.Equal(8, store.GetRows().Count);
    }

    [Fact]
    public void StoreCommitChangesAssignsKeysUpdatesDeletesAndPersists()
    {
        string dir = Path.Combine(Path.GetTempPath(), "jriapp-dynamic-" + Guid.NewGuid().ToString("N"));
        try
        {
            DynamicStore store = CreateStore(dir);
            Expando insert = new()
            {
                ["Name"] = "Inserted",
                ["Quantity"] = 2,
                ["Price"] = 3.5m,
                ["Active"] = true,
                ["LaunchDate"] = null
            };
            DynamicCommitResult result = store.CommitChanges([insert], [], []);
            DynamicInsertResult inserted = Assert.Single(result.Inserts);
            Assert.Equal(9, inserted.Id);
            Assert.Equal(9, store.GetById(9)["Id"]);
            Assert.Equal("Inserted", store.GetById(9)["Name"]);
            Assert.Equal(inserted.ModifiedDate, store.GetById(9)[DynamicStore.ModifiedDateField]);

            DynamicStore reloaded = CreateStore(dir);
            Assert.Equal(9, reloaded.GetRows().Count);
            Assert.Equal("Inserted", reloaded.GetById(9)["Name"]);

            Expando update = new()
            {
                ["Id"] = 9,
                ["Name"] = "Inserted Updated",
                ["Quantity"] = 4,
                ["Price"] = 5.5m,
                ["Active"] = false,
                ["LaunchDate"] = new DateTime(2025, 3, 4)
            };
            DynamicCommitResult updateResult = reloaded.CommitChanges([], [update], []);
            Assert.Single(updateResult.Updates);
            Expando updated = reloaded.GetById(9);
            Assert.Equal("Inserted Updated", updated["Name"]);
            Assert.Equal(4, updated["Quantity"]);
            Assert.Equal(updateResult.Updates[0].ModifiedDate, updated[DynamicStore.ModifiedDateField]);

            reloaded.CommitChanges([], [], [update]);
            Assert.Null(reloaded.GetById(9));
            Assert.Equal(8, CreateStore(dir).GetRows().Count);

            Assert.Throws<DomainServiceException>(() => reloaded.CommitChanges([], [update], []));
            Assert.Throws<DomainServiceException>(() => reloaded.CommitChanges([], [], [update]));
        }
        finally
        {
            if (Directory.Exists(dir))
            {
                Directory.Delete(dir, recursive: true);
            }
        }
    }

    private static List<int> Ids(QueryResult result)
    {
        return [.. result.result.Cast<Expando>().Select(x => (int)x["Id"])];
    }

    [Fact]
    public void QueryHelperFiltersSortsAndPages()
    {
        (DbSetInfo info, Expando[] rows) = QueryData();

        QueryResult<Expando> contains = RunQuery(info, rows, r =>
            r.filterInfo.FilterItems.Add(new() { fieldName = "Name", kind = FilterType.Contains, values = ["a"] }));
        Assert.Equal([1, 2, 3], Ids(contains).OrderBy(x => x));
        Assert.Equal(3, contains.totalCount);

        QueryResult<Expando> startsWith = RunQuery(info, rows, r =>
            r.filterInfo.FilterItems.Add(new() { fieldName = "Name", kind = FilterType.StartsWith, values = ["al"] }));
        Assert.Equal([1], Ids(startsWith));

        QueryResult<Expando> notEq = RunQuery(info, rows, r =>
            r.filterInfo.FilterItems.Add(new() { fieldName = "Quantity", kind = FilterType.NotEq, values = ["5"] }));
        Assert.Equal([2, 3], Ids(notEq).OrderBy(x => x));

        QueryResult<Expando> greater = RunQuery(info, rows, r =>
            r.filterInfo.FilterItems.Add(new() { fieldName = "Quantity", kind = FilterType.Gt, values = ["3"] }));
        Assert.Equal([1, 3], Ids(greater).OrderBy(x => x));

        QueryResult<Expando> equalsNull = RunQuery(info, rows, r =>
            r.filterInfo.FilterItems.Add(new() { fieldName = "LaunchDate", kind = FilterType.Equals, values = [null] }));
        Assert.Equal([2], Ids(equalsNull));

        QueryResult<Expando> betweenDates = RunQuery(info, rows, r =>
            r.filterInfo.FilterItems.Add(new()
            {
                fieldName = "LaunchDate",
                kind = FilterType.Between,
                values = ["2024-01-01T00:00:00.000Z", "2024-03-01T00:00:00.000Z"]
            }));
        Assert.Equal([1], Ids(betweenDates));

        QueryResult<Expando> sorted = RunQuery(info, rows, r =>
            r.sortInfo.SortItems.Add(new() { fieldName = "Price", sortOrder = SortOrder.DESC }));
        Assert.Equal([2, 1, 3], Ids(sorted));

        QueryResult<Expando> page = RunQuery(info, rows, r =>
        {
            r.pageSize = 1;
            r.pageIndex = 1;
            r.pageCount = 1;
            r.sortInfo.SortItems.Add(new() { fieldName = "Active", sortOrder = SortOrder.ASC });
        });
        Assert.Single(page.result);
        Assert.Equal([1], Ids(page));
        Assert.Equal(3, page.totalCount);

        Assert.Throws<DomainServiceException>(() => RunQuery(info, rows, r =>
            r.sortInfo.SortItems.Add(new() { fieldName = "Unknown" })));
        Assert.Throws<DomainServiceException>(() => RunQuery(info, rows, r =>
            r.filterInfo.FilterItems.Add(new() { fieldName = "Name", kind = FilterType.Between, values = ["a"] })));
    }

    [Fact]
    public void DynamicServiceBuildsMetadataAndInvalidatesAfterSchemaChange()
    {
        DynamicStore store = CreateStore();
        using DynamicDataService service = CreateDynamicService(store);

        MetadataResult metadata = service.ServiceGetMetadata();
        DbSetInfo dbSet = Assert.Single(metadata.dbSets);
        Assert.Equal(DynamicDataService.DBSET_NAME, dbSet.dbSetName);
        Assert.Equal(
            ["Id", "ModifiedDate", "Name", "Quantity", "Price", "Active", "LaunchDate"],
            dbSet.fieldInfos.Select(f => f.fieldName));
        Assert.Equal(typeof(Expando), dbSet.GetEntityType());
        Assert.Equal(typeof(RIAppDemo.BLL.DataManagers.DynamicItemDM), dbSet.GetHandlerType());
        Assert.Equal(typeof(DynamicItemValidator), dbSet.GetValidatorType());
        Assert.Contains(metadata.methods, m => m.methodName == "ReadDynamicItems" && m.isQuery);
        Assert.Contains(metadata.methods, m => m.methodName == "AddField" && !m.isQuery);
        Assert.Contains(metadata.methods, m => m.methodName == "RemoveField" && !m.isQuery);
        Assert.Contains(metadata.methods, m => m.methodName == "ResetSchema" && !m.isQuery);

        service.AddField(new DynamicFieldInfo { Name = "Notes", DataType = "String", IsNullable = true, MaxLength = 100 });
        MetadataResult updated = service.ServiceGetMetadata();
        Assert.Contains(updated.dbSets.Single().fieldInfos, f => f.fieldName == "Notes" && f.maxLength == 100);

        Assert.Throws<DomainServiceException>(
            () => service.AddField(new DynamicFieldInfo { Name = "Notes", DataType = "String" }));
        service.RemoveField("Notes");
        Assert.DoesNotContain(service.ServiceGetMetadata().dbSets.Single().fieldInfos, f => f.fieldName == "Notes");
    }

    [Fact]
    public async Task ValidatorRejectsBlankStringsAndNegativeNumbers()
    {
        DynamicStore store = CreateStore();
        using DynamicDataService service = CreateDynamicService(store);
        DbSetInfo info = service.BuildDbSetInfo();
        RowInfo rowInfo = new() { values = [] };
        rowInfo.SetDbSetInfo(info);
        Expando model = new()
        {
            ["Id"] = 1,
            ["Name"] = "   ",
            ["Quantity"] = -2,
            ["Price"] = 5m,
            ["Active"] = true,
            ["LaunchDate"] = null
        };

        using RequestCallContext scope = new(new RequestContext(service, rowInfo: rowInfo));
        DynamicItemValidator validator = new();
        List<ValidationErrorInfo> errors = (await validator.ValidateModelAsync(model, ["Name", "Quantity", "Price"])).ToList();

        Assert.Contains(errors, e => e.fieldName == "Name" && e.message.Contains("blank"));
        Assert.Contains(errors, e => e.fieldName == "Quantity" && e.message.Contains("negative"));
        Assert.DoesNotContain(errors, e => e.fieldName == "Price");
    }
}
