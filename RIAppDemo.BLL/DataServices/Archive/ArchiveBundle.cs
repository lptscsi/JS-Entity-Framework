using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;

namespace RIAppDemo.BLL.DataServices.Archive;

public static class ArchiveBundle
{
    public const int Limit = 25 * 1024 * 1024;

    public static async Task<MemoryStream> Build(Guid[] ids, Func<Guid,Task<ArchiveFile>> resolve,
        IArchiveDocumentStore files, CancellationToken token)
    {
        if(ids is not {Length: >0 and <=50} || ids.Distinct().Count()!=ids.Length)
            throw new ArgumentException("Select 1 to 50 distinct documents.");
        var output=new MemoryStream();
        var missing=new List<Guid>();
        var remaining=Limit;
        using(var zip=new ZipArchive(output,ZipArchiveMode.Create,true))
        {
            foreach(var id in ids)
            {
                token.ThrowIfCancellationRequested();
                ArchiveSession.RecordKey(id);
                var file=await resolve(id);
                if(file==null){missing.Add(id);continue;}
                if(file.Size<0 || file.Size>remaining)throw new ArgumentException("Selection exceeds 25 MiB.");
                Stream input;
                try { input=await files.Open(file,token); }
                catch(Exception e) when(e is IOException or InvalidDataException){missing.Add(id);continue;}
                await using(input)
                {
                    remaining-=file.Size;
                    var safe=new string(file.Name.Take(120).Select(c=>char.IsLetterOrDigit(c)||c is '-' or '_' or '.'?c:'_').ToArray());
                    await using var target=zip.CreateEntry($"{id:N}-{safe}",CompressionLevel.NoCompression).Open();
                    await input.CopyToAsync(target,token);
                }
            }
            if(missing.Count>0)
            {
                await using var report=new StreamWriter(zip.CreateEntry("missing.txt").Open());
                foreach(var id in missing)await report.WriteLineAsync(id.ToString());
            }
        }
        output.Position=0;
        return output;
    }
}
