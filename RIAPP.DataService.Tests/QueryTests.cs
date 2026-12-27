using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Query;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using Xunit;

namespace RIAPP.DataService.Tests;

public class QueryTests
{
    internal record Detail(string Name);
    internal record Item(int Id, string Name, DateTime? DeletedAt, Detail Detail);
    private static readonly IQueryable<Item> Items = new Item[]
    {
        new(3, "B", null, new("c")),
        new(2, "A", DateTime.UnixEpoch, new("a")),
        new(1, "A", null, new("b"))
    }.AsQueryable();

    internal static DbSetInfo Info(Type type)
    {
        Field detail = new() { fieldName = "Detail", fieldType = FieldType.Object };
        detail.nested.Add(new() { fieldName = "Name", dataType = DataType.String });
        return new DbSetInfo("Items", [
            new() { fieldName = "Id", isPrimaryKey = 1, dataType = DataType.Integer },
            new() { fieldName = "Name", dataType = DataType.String },
            new() { fieldName = "DeletedAt", dataType = DataType.DateTime, isNullable = true },
            detail]) { _EntityType = type };
    }

    private readonly TestService service = new();
    private readonly DbSetInfo info = Info(typeof(Item));

    private IQueryable<Item> Filter(string field, FilterType kind, params string[] values)
        => service.PerformFilter(Items, new() { FilterItems = [new() { fieldName = field, kind = kind, values = [.. values] }] }, info);

    [Fact]
    public void SortsDeclaredFieldsOnlyAndStabilizesPaging()
    {
        QueryRequest request = new() { pageSize = 2, pageCount = 1 };
        request.SetDbSetInfo(info);
        using var scope = new RequestCallContext(new(service, queryInfo: request));
        Assert.Equal([1, 2], service.PerformQuery(Items).Select(i => i.Id));
        request.sortInfo.SortItems.Add(new() { fieldName = "Name", sortOrder = SortOrder.DESC });
        Assert.Equal([3, 1], service.PerformQuery(Items).Select(i => i.Id));
        request.sortInfo.SortItems.Add(new() { fieldName = "Detail.Name" });
        Assert.Equal([3, 2], service.PerformQuery(Items).Select(i => i.Id));
        request.pageIndex = 1;
        Assert.Equal(1, service.PerformQuery(Items).Single().Id);
        request.sortInfo.SortItems.Add(new() { fieldName = "Unknown" });
        Assert.Throws<DomainServiceException>(() => service.PerformQuery(Items));
        request.sortInfo.SortItems[^1] = new() { fieldName = "Name", sortOrder = (SortOrder)42 };
        Assert.Throws<DomainServiceException>(() => service.PerformQuery(Items));
    }

    [Fact]
    public void ValidatesFiltersAndPreservesNull()
    {
        Assert.Equal([3, 1], Filter("DeletedAt", FilterType.Equals, (string)null).Select(i => i.Id));
        Assert.Equal([3, 1], Filter("Id", FilterType.Equals, "1", "3").Select(i => i.Id));
        Assert.Equal([2, 1], Filter("Id", FilterType.Between, "1", "2").Select(i => i.Id));
        Assert.Equal(2, Filter("Detail.Name", FilterType.StartsWith, "a").Single().Id);
        Assert.Equal([2, 1], Filter("Name", FilterType.StartsWith, "a").Select(i => i.Id));
        Assert.Equal([2, 1], Filter("Name", FilterType.Contains, "a").Select(i => i.Id));
        Assert.Equal([2, 1], Filter("Name", FilterType.EndsWith, "a").Select(i => i.Id));
        Assert.Throws<DomainServiceException>(() => Filter("Unknown", FilterType.Equals, "1"));
        Assert.Throws<DomainServiceException>(() => Filter("Id", FilterType.Between, "1"));
        Assert.Throws<DomainServiceException>(() => Filter("Id", FilterType.Equals));
        Assert.Throws<DomainServiceException>(() => Filter("Id", (FilterType)88, "1"));
    }

    [Fact]
    public async Task CountsBeforePagingAndPreservesFailureAndCancellation()
    {
        QueryRequest request = new() { pageSize = 1, pageCount = 1, isIncludeTotalCount = true };
        request.SetDbSetInfo(info);
        using var scope = new RequestCallContext(new(service, queryInfo: request));
        var result = service.PerformQuery(Items, q => Task.FromResult(q.Count()));
        Assert.Single(result.Data);
        Assert.Equal(3, await result.CountAsync());
        var failed = service.PerformQuery(Items, _ => Task.FromException<int>(new FormatException()));
        await Assert.ThrowsAsync<FormatException>(failed.CountAsync);
        var canceled = service.PerformQuery(Items, _ => Task.FromCanceled<int>(new CancellationToken(true)));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(canceled.CountAsync);
        request.isIncludeTotalCount = false;
        Assert.Null(await service.PerformQuery(Items, _ => throw new InvalidOperationException()).CountAsync());
    }

    [Fact]
    public void ConvertsRowsOnceInsideRequestAndValidatesKeys()
    {
        var helper = service.ServiceContainer.DataHelper;
        int reads = 0;
        IEnumerable<object> Read()
        {
            Assert.Same(service, RequestContext.Current.DataService);
            reads++;
            yield return Items.First();
            yield return Items.First();
        }
        IEnumerable<Row> rows;
        IEnumerable<Row> distinct;
        using (new RequestCallContext(new(service)))
        {
            ((FieldsList)info.fieldInfos).Initialize(helper);
            var generator = new RowGenerator(info, Read(), helper);
            rows = generator.CreateRows();
            distinct = generator.CreateDistinctRows();
            Assert.Equal(2, reads);
            var broken = new RowGenerator(info, new object[] { new Item(4, "x", null, new("y")), new object() }, helper);
            Assert.ThrowsAny<Exception>(() => broken.CreateRows());
            var row = new RowInfo { _dbSetInfo = info };
            Assert.Throws<DomainServiceException>(() => QueryEx.FindEntityQuery(Items, row, null));
        }
        Assert.Equal(["3", "3"], rows.Select(r => r.k));
        Assert.Equal("3", Assert.Single(distinct).k);
        Assert.Equal(2, reads);
    }

    [Fact]
    public void RepeatedSortAndMultiplePagesRetainExplicitOrder()
    {
        QueryRequest request = new() { pageSize = 1, pageCount = 2 };
        request.SetDbSetInfo(info);
        request.sortInfo.SortItems.Add(new() { fieldName = "Id", sortOrder = SortOrder.DESC });
        using var scope = new RequestCallContext(new(service, queryInfo: request));
        for (int pass = 0; pass < 2; pass++)
            Assert.Equal([3, 2], service.PerformQuery(Items).Select(i => i.Id));
        Assert.Single(request.sortInfo.SortItems);
    }

    [Fact]
    public void ValidatesPaginationBounds()
    {
        Assert.Throws<DomainServiceException>(() => service.GetPage(Items, int.MaxValue, 2, 1, info));
        Assert.Throws<DomainServiceException>(() => service.GetPage(Items, 0, 2, int.MaxValue, info));
        Assert.Same(Items, service.GetPage(Items, -1, 1, 1, info));
        info.enablePaging = false;
        Assert.Same(Items, service.GetPage(Items, 0, 1, 1, info));
    }
}
