using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;

namespace RIAppDemo.BLL.DataServices.Archive;

public record ArchiveFile(Guid Id, string Name, int Size, string Type, string Sha256);

public interface IArchiveDocumentStore
{
    Task<ArchiveFile> Stage(Stream source, string name, CancellationToken token, Guid? sampleId = null);
    void Publish(Guid id);
    void Discard(Guid id, bool published);
    Task<Stream> Open(ArchiveFile file, CancellationToken token);
    IEnumerable<(Guid Id,bool Staged)> Inventory();
}

public sealed class LocalArchiveDocuments : IArchiveDocumentStore
{
    public const int Limit = 10 * 1024 * 1024;
    private readonly string root;

    public LocalArchiveDocuments(string directory)
    {
        if (!Path.IsPathFullyQualified(directory) || directory.Split(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar).Contains(".."))
            throw new ArgumentException("Expected an absolute archive root.");
        root=Path.GetFullPath(directory);
        CheckRoot();
    }

    private void CheckRoot()
    {
        for (var dir=new DirectoryInfo(root); dir!=null; dir=dir.Parent)
            if (dir.LinkTarget != null || dir.Exists && dir.Attributes.HasFlag(FileAttributes.ReparsePoint))
                throw new IOException("Archive storage must not use linked directories.");
    }

    private string Location(Guid id, bool staging)
    {
        CheckRoot();
        string path=Path.Combine(root,id.ToString("N")+(staging?".part":".blob"));
        if(new FileInfo(path).LinkTarget!=null)throw new IOException("Linked document.");
        return path;
    }

    public async Task<ArchiveFile> Stage(Stream source,string name,CancellationToken token,Guid? sampleId=null)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Length>180 || name is "." or ".." ||
            name.Any(c=>char.IsControl(c) || "/\\:\"<>|?*".Contains(c)))
            throw new ArgumentException("Choose a plain file name.");
        var id=sampleId??Guid.NewGuid();
        var path=Location(id,true);
        Directory.CreateDirectory(root);
        var file=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None,65536,true);
        try
        {
            await using(file)
            {
                var chunk=new byte[65536];
                int read;
                while((read=await source.ReadAsync(chunk,token))!=0)
                {
                    if(file.Length+read>Limit)throw new ArgumentException("Attachment exceeds 10 MiB.");
                    await file.WriteAsync(chunk.AsMemory(0,read),token);
                }
            }
            var bytes=await File.ReadAllBytesAsync(path,token);
            var type=ArchiveContent.Validate(bytes,Path.GetExtension(name).ToLowerInvariant());
            return new(id,name,bytes.Length,type,Convert.ToHexString(SHA256.HashData(bytes)));
        }
        catch
        {
            Discard(id,false);
            throw;
        }
    }

    public void Publish(Guid id) => File.Move(Location(id,true),Location(id,false));
    public void Discard(Guid id,bool published) => File.Delete(Location(id,!published));

    public async Task<Stream> Open(ArchiveFile file,CancellationToken token)
    {
        var stream=new FileStream(Location(file.Id,false),FileMode.Open,FileAccess.Read,FileShare.Read,65536,true);
        try
        {
            if(stream.Length!=file.Size || Convert.ToHexString(await SHA256.HashDataAsync(stream,token))!=file.Sha256)
                throw new InvalidDataException("Document integrity check failed.");
            stream.Position=0;
            return stream;
        }
        catch { await stream.DisposeAsync(); throw; }
    }

    public IEnumerable<(Guid Id,bool Staged)> Inventory()
    {
        CheckRoot();
        if (!Directory.Exists(root)) yield break;
        foreach(var path in Directory.EnumerateFiles(root))
            if(Path.GetExtension(path) is ".part" or ".blob" &&
                Guid.TryParseExact(Path.GetFileNameWithoutExtension(path),"N",out var id))
                yield return (id,path.EndsWith(".part",StringComparison.Ordinal));
    }
}
