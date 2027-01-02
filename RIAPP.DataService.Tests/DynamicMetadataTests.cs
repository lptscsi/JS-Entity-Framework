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

    private sealed class MutableService(IServiceContainer container, bool share = true) : BaseDomainService(container)
    {
        protected override bool ShareMetadata => share;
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

    internal static ServiceContainer<T> CreateContainer<T>(params object[] extras) where T : BaseDomainService
    {
        Serializer serializer = new();
        ValueConverter<T> converter = new(serializer);
        DataHelper<T> helper = new(serializer, converter);
        return new ServiceContainer<T>(new Provider([converter, helper, ..extras]), serializer);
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
    public void RequestMetadataIsStableWithinOneContextAndIsolatedAcrossContexts()
    {
        MutableService.FieldName = "Document";
        using MutableService first = new(CreateContainer<MutableService>(), false);
        var metadata = first.GetMetadata();
        MutableService.FieldName = "Folder";
        using MutableService second = new(CreateContainer<MutableService>(), false);
        Assert.Same(metadata, first.GetMetadata());
        Assert.Equal("Document", metadata.DbSets["Items"].fieldInfos.Single().fieldName);
        Assert.Equal("Folder", second.GetMetadata().DbSets["Items"].fieldInfos.Single().fieldName);
    }

    [Fact]
    public void ArchiveCatalogHasFixedMetadataWithoutLoadingAnyNavigation()
    {
        using var database = Npgsql.NpgsqlDataSource.Create("Host=localhost");
        using var service = new RIAppDemo.BLL.DataServices.Archive.ArchiveSchemaService(
            CreateContainer<RIAppDemo.BLL.DataServices.Archive.ArchiveSchemaService>(), database);
        var sets = service.GetMetadata().DbSets;
        Assert.Equal(["Id", "Name"], sets["EntityType"].fieldInfos.Select(f => f.fieldName));
        Assert.Equal(["Id", "Name", "EntityTypeId", "Fields", "SchemaRevision"], sets["Entity"].fieldInfos.Select(f => f.fieldName));
        Assert.Equal(["Id", "Name", "RootId", "Revision"], sets["Navigation"].fieldInfos.Select(f => f.fieldName));
        Assert.Equal(["Id", "NavigationId", "SourceId", "Relation", "TargetId", "Revision", "InverseRelation"],
            sets["EntityLink"].fieldInfos.Select(f => f.fieldName));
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

        IReadOnlyList<DynamicFieldInfo> detailSchema = store.GetDetailSchema();
        Assert.Equal(["ItemId", "Description", "Quantity", "UnitPrice"], detailSchema.Select(f => f.Name));
        List<Expando> detailRows = store.GetDetailRows();
        Assert.Equal(10, detailRows.Count);
        Assert.Equal(2, store.GetDetailsByItemId(1).Count);
        Assert.Empty(store.GetDetailsByItemId(4));
        Assert.Empty(store.GetDetailsByItemId(7));
        Assert.Equal("Standard finish", detailRows[0]["Description"]);
        Assert.Equal(2, detailRows[0]["Quantity"]);
        Assert.Equal(19.99m, detailRows[0]["UnitPrice"]);
        Assert.Equal(1, detailRows[0][DynamicStore.ItemIdField]);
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
        Assert.Equal(["ItemId", "Description", "Quantity", "UnitPrice"], store.GetDetailSchema().Select(f => f.Name));
        Assert.Equal(10, store.GetDetailRows().Count);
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
            Assert.Equal(10, reloaded.GetDetailRows().Count);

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

    [Fact]
    public void StoreCommitDetailChangesAssignsKeysValidatesPersistsAndCascades()
    {
        string dir = Path.Combine(Path.GetTempPath(), "jriapp-dynamic-details-" + Guid.NewGuid().ToString("N"));
        try
        {
            DynamicStore store = CreateStore(dir);
            Expando insert = new()
            {
                [DynamicStore.ItemIdField] = 1,
                ["Description"] = "Extra option",
                ["Quantity"] = 2,
                ["UnitPrice"] = 3.5m
            };
            DynamicCommitResult insertResult = store.CommitDetailChanges([insert], [], []);
            DynamicInsertResult inserted = Assert.Single(insertResult.Inserts);
            Assert.Equal(11, inserted.Id);
            Assert.Equal(3, store.GetDetailsByItemId(1).Count);
            Expando stored = store.GetDetailById(11);
            Assert.Equal("Extra option", stored["Description"]);
            Assert.Equal(inserted.ModifiedDate, stored[DynamicStore.ModifiedDateField]);

            DynamicStore reloaded = CreateStore(dir);
            Assert.Equal(11, reloaded.GetDetailRows().Count);
            Assert.Equal("Extra option", reloaded.GetDetailById(11)["Description"]);

            Expando update = new()
            {
                [DynamicStore.IdField] = 11,
                [DynamicStore.ItemIdField] = 2,
                ["Description"] = "Moved option",
                ["Quantity"] = 4,
                ["UnitPrice"] = 5.5m
            };
            DynamicCommitResult updateResult = reloaded.CommitDetailChanges([], [update], []);
            Assert.Single(updateResult.Updates);
            Assert.Equal(2, reloaded.GetDetailsByItemId(1).Count);
            Assert.Equal(2, reloaded.GetDetailsByItemId(2).Count);
            Assert.Equal("Moved option", reloaded.GetDetailById(11)["Description"]);
            Assert.Equal(updateResult.Updates[0].ModifiedDate, reloaded.GetDetailById(11)[DynamicStore.ModifiedDateField]);

            reloaded.CommitDetailChanges([], [], [update]);
            Assert.Null(reloaded.GetDetailById(11));
            Assert.Throws<DomainServiceException>(() => reloaded.CommitDetailChanges([], [], [update]));

            Expando orphan = new()
            {
                [DynamicStore.ItemIdField] = 999,
                ["Description"] = "Orphan",
                ["Quantity"] = 1,
                ["UnitPrice"] = 1m
            };
            Assert.Throws<DomainServiceException>(() => reloaded.CommitDetailChanges([orphan], [], []));
            Assert.Equal(10, reloaded.GetDetailRows().Count);

            Expando parentDelete = new() { [DynamicStore.IdField] = 1 };
            reloaded.CommitChanges([], [], [parentDelete]);
            Assert.Null(reloaded.GetById(1));
            Assert.Empty(reloaded.GetDetailsByItemId(1));
            Assert.Equal(8, reloaded.GetDetailRows().Count);
            Assert.Equal(8, CreateStore(dir).GetDetailRows().Count);
        }
        finally
        {
            if (Directory.Exists(dir))
            {
                Directory.Delete(dir, recursive: true);
            }
        }
    }

    [Fact]
    public void StoreMigratesLegacyParentOnlyFileBySeedingDetails()
    {
        string dir = Path.Combine(Path.GetTempPath(), "jriapp-dynamic-migrate-" + Guid.NewGuid().ToString("N"));
        try
        {
            DynamicStore store = CreateStore(dir);
            Assert.Equal(8, store.GetRows().Count);
            string file = Path.Combine(dir, "dynamic-demo.json");
            using (JsonDocument doc = JsonDocument.Parse(File.ReadAllText(file)))
            {
                JsonElement root = doc.RootElement;
                Dictionary<string, object> legacy = new()
                {
                    ["Schema"] = root.GetProperty("Schema").Clone(),
                    ["Rows"] = root.GetProperty("Rows").Clone(),
                    ["NextId"] = root.GetProperty("NextId").GetInt32()
                };
                File.WriteAllText(file, JsonSerializer.Serialize(legacy));
            }

            DynamicStore migrated = CreateStore(dir);
            Assert.Equal(8, migrated.GetRows().Count);
            Assert.Equal(["Name", "Quantity", "Price", "Active", "LaunchDate"], migrated.GetSchema().Select(f => f.Name));
            Assert.Equal(10, migrated.GetDetailRows().Count);
            Assert.Equal(2, migrated.GetDetailsByItemId(1).Count);
            Assert.Equal(11, migrated.GetDetailRows().Max(r => (int)r[DynamicStore.IdField]) + 1);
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
        Assert.Equal(2, metadata.dbSets.Count);
        DbSetInfo dbSet = metadata.dbSets.Single(s => s.dbSetName == DynamicDataService.DBSET_NAME);
        Assert.Equal(
            ["Id", "ModifiedDate", "Name", "Quantity", "Price", "Active", "LaunchDate", "StockValue", "Details"],
            dbSet.fieldInfos.Select(f => f.fieldName));
        Assert.Equal(typeof(Expando), dbSet.GetEntityType());
        Assert.Equal(typeof(RIAppDemo.BLL.DataManagers.DynamicItemDM), dbSet.GetHandlerType());
        Assert.Equal(typeof(DynamicItemValidator), dbSet.GetValidatorType());
        Field stockValue = dbSet.fieldInfos.Single(f => f.fieldName == "StockValue");
        Assert.Equal(FieldType.Calculated, stockValue.fieldType);
        Assert.Equal("Quantity,Price", stockValue.dependentOn);
        Field detailsNav = dbSet.fieldInfos.Single(f => f.fieldName == "Details");
        Assert.Equal(FieldType.Navigation, detailsNav.fieldType);

        DbSetInfo detailSet = metadata.dbSets.Single(s => s.dbSetName == DynamicDataService.DETAIL_DBSET_NAME);
        Assert.False(detailSet.enablePaging);
        Assert.Equal(
            ["Id", "ModifiedDate", "ItemId", "Description", "Quantity", "UnitPrice", "LineTotal", "Item"],
            detailSet.fieldInfos.Select(f => f.fieldName));
        Assert.Equal(typeof(Expando), detailSet.GetEntityType());
        Assert.Equal(typeof(RIAppDemo.BLL.DataManagers.DynamicItemDetailDM), detailSet.GetHandlerType());
        Assert.Equal(typeof(DynamicItemValidator), detailSet.GetValidatorType());
        Field lineTotal = detailSet.fieldInfos.Single(f => f.fieldName == "LineTotal");
        Assert.Equal(FieldType.Calculated, lineTotal.fieldType);
        Assert.Equal("Quantity,UnitPrice", lineTotal.dependentOn);
        Field itemNav = detailSet.fieldInfos.Single(f => f.fieldName == "Item");
        Assert.Equal(FieldType.Navigation, itemNav.fieldType);

        Association assoc = Assert.Single(metadata.associations);
        Assert.Equal(DynamicDataService.DETAIL_ASSOCIATION_NAME, assoc.name);
        Assert.Equal(DynamicDataService.DBSET_NAME, assoc.parentDbSetName);
        Assert.Equal(DynamicDataService.DETAIL_DBSET_NAME, assoc.childDbSetName);
        Assert.Equal("Item", assoc.childToParentName);
        Assert.Equal("Details", assoc.parentToChildrenName);
        Assert.Equal(DeleteAction.Cascade, assoc.onDeleteAction);
        FieldRel rel = Assert.Single(assoc.fieldRels);
        Assert.Equal(DynamicStore.IdField, rel.parentField);
        Assert.Equal(DynamicStore.ItemIdField, rel.childField);

        Assert.Contains(metadata.methods, m => m.methodName == "ReadDynamicItems" && m.isQuery);
        Assert.Contains(metadata.methods, m => m.methodName == "ReadDynamicItemDetails" && m.isQuery);
        Assert.Contains(metadata.methods, m => m.methodName == "AddField" && !m.isQuery);
        Assert.Contains(metadata.methods, m => m.methodName == "RemoveField" && !m.isQuery);
        Assert.Contains(metadata.methods, m => m.methodName == "ResetSchema" && !m.isQuery);

        service.AddField(new DynamicFieldInfo { Name = "Notes", DataType = "String", IsNullable = true, MaxLength = 100 });
        MetadataResult updated = service.ServiceGetMetadata();
        Assert.Contains(
            updated.dbSets.Single(s => s.dbSetName == DynamicDataService.DBSET_NAME).fieldInfos,
            f => f.fieldName == "Notes" && f.maxLength == 100);
        Assert.Contains(
            updated.dbSets.Single(s => s.dbSetName == DynamicDataService.DETAIL_DBSET_NAME).fieldInfos,
            f => f.fieldName == "Description" && f.maxLength == 100);

        Assert.Throws<DomainServiceException>(
            () => service.AddField(new DynamicFieldInfo { Name = "Notes", DataType = "String" }));
        service.RemoveField("Notes");
        MetadataResult removed = service.ServiceGetMetadata();
        Assert.DoesNotContain(
            removed.dbSets.Single(s => s.dbSetName == DynamicDataService.DBSET_NAME).fieldInfos,
            f => f.fieldName == "Notes");
        Assert.Equal(
            ["Id", "ModifiedDate", "ItemId", "Description", "Quantity", "UnitPrice", "LineTotal", "Item"],
            removed.dbSets.Single(s => s.dbSetName == DynamicDataService.DETAIL_DBSET_NAME).fieldInfos.Select(f => f.fieldName));
    }

    [Fact]
    public void RemovingCalculatedFieldDependencyKeepsMetadataValid()
    {
        DynamicStore store = CreateStore();
        using DynamicDataService service = CreateDynamicService(store);

        service.RemoveField("Price");
        MetadataResult removed = service.ServiceGetMetadata();
        DbSetInfo dbSet = removed.dbSets.Single(s => s.dbSetName == DynamicDataService.DBSET_NAME);
        Assert.DoesNotContain(dbSet.fieldInfos, f => f.fieldName == "Price");
        Assert.DoesNotContain(dbSet.fieldInfos, f => f.fieldName == "StockValue");
        Assert.Equal(
            ["Id", "ModifiedDate", "Name", "Quantity", "Active", "LaunchDate", "Details"],
            dbSet.fieldInfos.Select(f => f.fieldName));
        foreach (Field field in dbSet.fieldInfos.Where(f => f.fieldType == FieldType.Calculated))
        {
            foreach (string dependency in (field.dependentOn ?? "").Split(",", StringSplitOptions.RemoveEmptyEntries))
            {
                Assert.Contains(dbSet.fieldInfos, f => f.fieldName == dependency);
            }
        }

        service.AddField(new DynamicFieldInfo { Name = "Price", DataType = "Decimal", IsNullable = true });
        MetadataResult restored = service.ServiceGetMetadata();
        Field stockValue = restored.dbSets
            .Single(s => s.dbSetName == DynamicDataService.DBSET_NAME)
            .fieldInfos
            .Single(f => f.fieldName == "StockValue");
        Assert.Equal(FieldType.Calculated, stockValue.fieldType);
        Assert.Equal("Quantity,Price", stockValue.dependentOn);
    }

    [Fact]
    public void QueryHelperFiltersAndSortsDetailRowsByItemId()
    {
        DynamicStore store = CreateStore();
        using DynamicDataService service = CreateDynamicService(store);
        DbSetInfo detailInfo = service.ServiceGetMetadata().dbSets
            .Single(s => s.dbSetName == DynamicDataService.DETAIL_DBSET_NAME);
        QueryRequest request = new() { pageSize = 50, pageCount = 1, pageIndex = -1 };
        request.SetDbSetInfo(detailInfo);
        request.filterInfo.FilterItems.Add(new() { fieldName = DynamicStore.ItemIdField, kind = FilterType.Equals, values = ["1"] });
        request.sortInfo.SortItems.Add(new() { fieldName = DynamicStore.IdField, sortOrder = SortOrder.ASC });

        QueryResult<Expando> result = DynamicQueryHelper.Query(
            store.GetDetailRows(), request, detailInfo, service.ServiceContainer.DataHelper);

        Assert.Equal([1, 2], result.result.Cast<Expando>().Select(r => (int)r[DynamicStore.IdField]));
        Assert.Equal(2, result.totalCount);
        Assert.All(result.result.Cast<Expando>(), r => Assert.Equal(1, (int)r[DynamicStore.ItemIdField]));

        QueryRequest emptyParent = new() { pageSize = 50, pageCount = 1, pageIndex = -1 };
        emptyParent.SetDbSetInfo(detailInfo);
        emptyParent.filterInfo.FilterItems.Add(new() { fieldName = DynamicStore.ItemIdField, kind = FilterType.Equals, values = ["4"] });
        QueryResult<Expando> empty = DynamicQueryHelper.Query(
            store.GetDetailRows(), emptyParent, detailInfo, service.ServiceContainer.DataHelper);
        Assert.Empty(empty.result);
        Assert.Equal(0, empty.totalCount);

        QueryRequest sorted = new() { pageSize = 50, pageCount = 1, pageIndex = -1 };
        sorted.SetDbSetInfo(detailInfo);
        sorted.sortInfo.SortItems.Add(new() { fieldName = DynamicStore.IdField, sortOrder = SortOrder.DESC });
        QueryResult<Expando> sortedResult = DynamicQueryHelper.Query(
            store.GetDetailRows(), sorted, detailInfo, service.ServiceContainer.DataHelper);
        Assert.Equal(10, sortedResult.result.Cast<Expando>().First()[DynamicStore.IdField]);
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

        DbSetInfo detailInfo = service.BuildDetailDbSetInfo();
        RowInfo detailRowInfo = new() { values = [] };
        detailRowInfo.SetDbSetInfo(detailInfo);
        Expando detailModel = new()
        {
            ["Id"] = 1,
            [DynamicStore.ItemIdField] = 1,
            ["Description"] = "  ",
            ["Quantity"] = -1,
            ["UnitPrice"] = -5m
        };
        using RequestCallContext detailScope = new(new RequestContext(service, rowInfo: detailRowInfo));
        List<ValidationErrorInfo> detailErrors = (await validator.ValidateModelAsync(
            detailModel, ["Description", "Quantity", "UnitPrice"])).ToList();
        Assert.Contains(detailErrors, e => e.fieldName == "Description" && e.message.Contains("blank"));
        Assert.Contains(detailErrors, e => e.fieldName == "Quantity" && e.message.Contains("negative"));
        Assert.Contains(detailErrors, e => e.fieldName == "UnitPrice" && e.message.Contains("negative"));
    }
}
