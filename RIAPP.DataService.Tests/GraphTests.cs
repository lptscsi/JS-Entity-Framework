using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using System.Diagnostics;
using Xunit;
using Xunit.Abstractions;

namespace RIAPP.DataService.Tests;

public class GraphTests(ITestOutputHelper output)
{
    internal static RunTimeMetadata Model(params string[] names)
    {
        DbSetInfoMap sets = new(Array.Empty<DbSetRec>());
        foreach (string name in names)
            sets.Add(name, new DbSetInfo(name) { _EntityType = typeof(object) });
        return new(sets, new(), null, null, []);
    }

    private static DbSet Rows(string name, int count = 1)
    {
        DbSet set = new() { dbSetName = name, rows = [] };
        for (int i = 0; i < count; i++)
            set.rows.Add(new RowInfo { clientKey = i.ToString(), changeType = ChangeType.Added });
        return set;
    }

    private static ChangeSetGraph Pairs(int count)
    {
        var model = Model("Node", "Rule");
        model.Associations.Add("Source", new() { parentDbSetName = "Node", childDbSetName = "Rule" });
        ChangeSetRequest request = new() { dbSets = [Rows("Rule", count), Rows("Node", count)] };
        for (int i = 0; i < count; i++)
            request.trackAssocs.Add(new() { assocName = "Source", parentKey = i.ToString(), childKey = i.ToString() });
        return new(request, model);
    }

    [Fact]
    public void ParentPrecedesChildAndBothLinksResolve()
    {
        var graph = Pairs(1);
        graph.Prepare();
        var rows = graph.InsertList.ToArray();
        Assert.Same(graph.ChangeSet.dbSets[1].rows[0], rows[0]);
        Assert.Same(rows[0], Assert.Single(graph.GetParents(rows[1])).ParentRow);
        Assert.Same(rows[1], Assert.Single(graph.GetChildren(rows[0])).ChildRow);
    }

    [Fact]
    public void RetainsDistinctAssociationsBetweenTheSameRowsInRequestOrder()
    {
        var request = Pairs(1).ChangeSet;
        var model = Model("Node", "Rule");
        foreach (var name in new[] { "Source", "Target" })
            model.Associations.Add(name, new() { name = name, parentDbSetName = "Node", childDbSetName = "Rule" });
        request.trackAssocs.Add(new() { assocName = "Target", parentKey = "0", childKey = "0" });
        var graph = new ChangeSetGraph(request, model);
        graph.Prepare();
        var rows = graph.InsertList.ToArray();
        Assert.Equal(["Source", "Target"], graph.GetParents(rows[1]).Select(p => p.Association.name));
        Assert.Equal(graph.GetParents(rows[1]), graph.GetChildren(rows[0]));
    }

    [Fact]
    public void SortsTransitiveAndMultipleParentsOnceAndReversesDeletes()
    {
        var model = Model("A", "B", "C", "D", "E");
        foreach (var edge in new[] { "DA", "AC", "BC", "BC2", "CC" })
            model.Associations.Add(edge, new() { parentDbSetName = edge[..1], childDbSetName = edge[1..2] });
        ChangeSetRequest request = new() { dbSets = [Rows("E", 3), Rows("C", 3), Rows("D", 3), Rows("B", 3)] };
        foreach (var set in request.dbSets)
        {
            set.rows[1].changeType = ChangeType.Updated;
            set.rows[2].changeType = ChangeType.Deleted;
        }
        var graph = new ChangeSetGraph(request, model);
        graph.Prepare();
        var ordered = graph.GetSortedDbSets();
        Assert.Equal("BDCE", string.Concat(ordered.Select(s => s.dbSetName)));
        Assert.Equal(ordered.Select(s => s.rows[0]), graph.InsertList);
        Assert.Equal(ordered.Select(s => s.rows[1]), graph.UpdateList);
        Assert.Equal(ordered.Reverse().Select(s => s.rows[2]), graph.DeleteList);
    }

    [Fact]
    public void RejectsCyclesAndMalformedLinks()
    {
        var model = Model("Node", "Rule");
        model.Associations.Add("Source", new() { parentDbSetName = "Node", childDbSetName = "Rule" });
        model.Associations.Add("Inverse", new() { parentDbSetName = "Rule", childDbSetName = "Node" });
        var graph = new ChangeSetGraph(Pairs(1).ChangeSet, model);
        Assert.Contains("Node, Rule", Assert.Throws<Core.Exceptions.DomainServiceException>(graph.Prepare).Message);
        Assert.Empty(graph.InsertList);
        graph = Pairs(1);
        graph.ChangeSet.trackAssocs[0].assocName = "Missing";
        Assert.Contains("Missing", Assert.Throws<Core.Exceptions.DomainServiceException>(graph.Prepare).Message);
        graph = Pairs(1);
        graph.ChangeSet.trackAssocs[0].childKey = "unknown";
        Assert.Contains("Rule:unknown", Assert.Throws<Core.Exceptions.DomainServiceException>(graph.Prepare).Message);
        graph = Pairs(2);
        graph.ChangeSet.dbSets[0].rows[1].clientKey = "0";
        Assert.Contains("Rule:0", Assert.Throws<Core.Exceptions.DomainServiceException>(graph.Prepare).Message);
    }

    [Theory]
    [InlineData(100)]
    [InlineData(1000)]
    [InlineData(10000)]
    public void MeasurePreparationAndLookup(int rows)
    {
        var graph = Pairs(rows / 2);
        long start = Stopwatch.GetTimestamp();
        long bytes = GC.GetAllocatedBytesForCurrentThread();
        graph.Prepare();
        long prepared = Stopwatch.GetTimestamp();
        long allocated = GC.GetAllocatedBytesForCurrentThread();
        int edges = 0;
        foreach (var row in graph.InsertList)
            edges += graph.GetParents(row).Length + graph.GetChildren(row).Length;
        long end = Stopwatch.GetTimestamp();
        long total = GC.GetAllocatedBytesForCurrentThread();
        Assert.Equal(rows, edges);
        output.WriteLine($"Rows {rows} prepare {Stopwatch.GetElapsedTime(start, prepared).TotalMilliseconds:F3} ms {allocated - bytes} B lookup {Stopwatch.GetElapsedTime(prepared, end).TotalMilliseconds:F3} ms {total - allocated} B");
    }
}
