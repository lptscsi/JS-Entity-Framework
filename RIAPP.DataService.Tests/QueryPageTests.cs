using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using System.Text.Json;
using Xunit;

namespace RIAPP.DataService.Tests;

public class QueryPageTests
{
    [Theory]
    [InlineData(0,0,false)]
    [InlineData(1,0,true)]
    [InlineData(100,10000,true)]
    [InlineData(101,0,false)]
    [InlineData(1,10001,false)]
    [InlineData(1,-1,false)]
    public void PageLimits(int size,int offset,bool valid)
    {
        var request = new QueryPage(offset:offset);
        var exception = Record.Exception(() => request.Validate(size,1,100,10000));
        if (valid) Assert.Null(exception);
        else Assert.IsType<ArgumentException>(exception);
    }

    [Fact]
    public void CursorRequiresExactlyOneDirectionAndNoOffset()
    {
        foreach (var page in new[] {new QueryPage("x"),new QueryPage("","forward"),
            new QueryPage(null,"backward"),new QueryPage("x","forward",0),new QueryPage("x","sideways")})
            Assert.Throws<ArgumentException>(()=>page.Validate(1,1,100,10000));
        Assert.Throws<JsonException>(()=>JsonSerializer.Deserialize<QueryPage>("""{"surprise":1}"""));
        Assert.Throws<ArgumentException>(()=>new QueryRequest().Bind<QueryPage>());
    }

    [Fact]
    public void ScopeAndVisibilityParticipateInMetadataIdentity()
    {
        var service = typeof(QueryPageTests);
        var descriptor = MetadataHelper.InternDescriptor(service,"tenant1/nav1","v1");
        Assert.Equal(descriptor,MetadataHelper.InternDescriptor(service,"tenant1/nav1","v1"));
        Assert.NotEqual(descriptor.Version,MetadataHelper.InternDescriptor(service,"tenant2/nav1","v1").Version);
        Assert.NotEqual(descriptor.Version,MetadataHelper.InternDescriptor(service,"tenant1/nav2","v1").Version);
        Assert.NotEqual(descriptor.Version,MetadataHelper.InternDescriptor(service,"tenant1/nav1","v2").Version);
        MetadataHelper.ClearMetadataCache(service);
        Assert.Equal(descriptor.Version,MetadataHelper.InternDescriptor(service,"tenant1/nav1","v1").Version);
    }
}
