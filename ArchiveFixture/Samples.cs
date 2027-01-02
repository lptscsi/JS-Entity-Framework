using RIAppDemo.BLL.DataServices.Archive;
using System.Text;
using System.Security.Cryptography;

internal static class Samples
{
    private static byte[] Pdf()
    {
        const string page="BT /F1 22 Tf 70 700 Td (Archive contract D-2027-002) Tj ET";
        string[] objects = [
            "<< /Type /Catalog /Pages 2 0 R >>",
            "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
            $"<< /Length {page.Length} >>\nstream\n{page}\nendstream"];
        var pdf=new StringBuilder("%PDF-1.4\n");
        var offsets=new List<int>();
        foreach(var obj in objects)
        {
            offsets.Add(pdf.Length);
            pdf.Append($"{offsets.Count} 0 obj\n{obj}\nendobj\n");
        }
        var start=pdf.Length;
        pdf.Append("xref\n0 6\n0000000000 65535 f \n");
        foreach(var offset in offsets) pdf.Append($"{offset:D10} 00000 n \n");
        pdf.Append($"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n");
        return Encoding.ASCII.GetBytes(pdf.ToString());
    }

    internal static async Task Materialize(ArchiveSession session, LocalArchiveDocuments files, bool verify, CancellationToken token)
    {
        var samples = new (int Number,string Name,byte[] Bytes)[] {
            (15,"terms.txt",Encoding.UTF8.GetBytes("Contract D-17\nDelivery in 30 days.\n")),
            (16,"contract.pdf",Pdf()),
            (17,"stamp.png",Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="))
        };
        foreach(var sample in samples)
        {
            var id=Guid.Parse($"02900000-0000-7000-8000-{sample.Number:D12}");
            var record=Guid.Parse($"01900000-0000-7000-8000-{sample.Number:D12}");
            if ((await session.Records(3,record,1)).Single().Document!=id)
                throw new InvalidOperationException("Unexpected seed revision.");
            if (!verify && !files.Inventory().Contains((id,false)))
            {
                var file=await files.Stage(new MemoryStream(sample.Bytes),sample.Name,token,id);
                files.Publish(file.Id);
                await session.Execute("""
                    INSERT INTO "entity-data".document_file VALUES($1,$2,$3,$4,$5)
                    ON CONFLICT(document_id) DO NOTHING
                    """,file.Id,file.Name,file.Size,file.Type,file.Sha256);
            }
            var expected=Convert.ToHexString(SHA256.HashData(sample.Bytes));
            var metadata=(await session.Query("""
                SELECT display_name,byte_count,content_type,sha256 FROM "entity-data".document_file WHERE document_id=$1
                """,r=>new ArchiveFile(id,r.GetString(0),r.GetInt32(1),r.GetString(2),r.GetString(3)),id)).Single();
            if(metadata.Sha256!=expected)throw new InvalidDataException("Unexpected sample hash.");
            await using var opened=await files.Open(metadata,token);
        }
    }
}
