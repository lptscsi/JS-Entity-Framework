using RIAppDemo.BLL.DataServices.Archive;
using Xunit;

namespace RIAPP.DataService.Tests;

public sealed class ArchiveDocumentTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("archive-doc-").FullName;

    [Fact]
    public async Task SelectionBundleChecksSizeNamesMissingAndCancellation()
    {
        var store=new LocalArchiveDocuments(root);
        var file=await store.Stage(new MemoryStream("example"u8.ToArray()),"terms.txt",default);
        store.Publish(file.Id);
        Guid[] ids=[Guid.CreateVersion7(),Guid.CreateVersion7(),Guid.CreateVersion7()];
        using var output=await ArchiveBundle.Build(ids,id=>Task.FromResult(id==ids[2]?file with {Id=id}:file),store,default);
        using var zip=new System.IO.Compression.ZipArchive(output);
        Assert.Equal(3,zip.Entries.Select(e=>e.Name).Distinct().Count());
        Assert.NotNull(zip.GetEntry("missing.txt"));
        await Assert.ThrowsAsync<ArgumentException>(()=>ArchiveBundle.Build(ids,
            _=>Task.FromResult(file with {Size=ArchiveBundle.Limit+1}),store,default));
        await Assert.ThrowsAsync<ArgumentException>(()=>ArchiveBundle.Build(new Guid[51],_=>Task.FromResult(file),store,default));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(()=>ArchiveBundle.Build(ids,_=>Task.FromResult(file),store,new(true)));
    }

    [Fact]
    public async Task ImmutableFilesSurviveRestartAndDetectChanges()
    {
        var store=new LocalArchiveDocuments(root);
        var bytes="attachment"u8.ToArray();
        var staged=await store.Stage(new MemoryStream(bytes),"terms.txt",default);
        Assert.True(store.Inventory().Single().Staged);
        store.Publish(staged.Id);
        var restarted=new LocalArchiveDocuments(root);
        await using(var content=await restarted.Open(staged,default))
            Assert.Equal(bytes.Length,content.Length);
        await restarted.Stage(new MemoryStream(bytes),"again.txt",default,staged.Id);
        Assert.Throws<IOException>(()=>restarted.Publish(staged.Id));
        restarted.Discard(staged.Id,false);
        await Assert.ThrowsAsync<InvalidDataException>(()=>restarted.Open(staged with {Sha256="bad"},default));
        restarted.Discard(staged.Id,true);
        await Assert.ThrowsAsync<FileNotFoundException>(()=>restarted.Open(staged,default));
    }

    [Fact]
    public async Task RejectsUnsafeNamesAndInvalidData()
    {
        Assert.Throws<ArgumentException>(()=>new LocalArchiveDocuments(Path.Combine(root,"..","outside")));
        var store=new LocalArchiveDocuments(root);
        foreach(var name in new[]{"../bad.txt",@"..\bad.txt","bad\r\n.txt","empty.txt","wrong.pdf","wrong.jpg","wrong.png","bad.exe"})
            await Assert.ThrowsAsync<ArgumentException>(()=>store.Stage(new MemoryStream(name=="empty.txt"?[]:"invalid"u8.ToArray()),name,default));
        await Assert.ThrowsAnyAsync<ArgumentException>(()=>store.Stage(new MemoryStream([255]),"invalid.txt",default));
        await Assert.ThrowsAsync<ArgumentException>(()=>store.Stage(new MemoryStream(new byte[LocalArchiveDocuments.Limit+1]),"large.txt",default));
        Assert.Empty(store.Inventory());
    }

    public void Dispose()
    {
        foreach(var file in Directory.EnumerateFiles(root))File.Delete(file);
        Directory.Delete(root);
    }
}
