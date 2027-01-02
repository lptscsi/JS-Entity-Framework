using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Npgsql;

namespace RIAppDemo.BLL.DataServices.Archive;

public partial class ArchiveService
{
    internal static async Task<bool> SupportsFiles(ArchiveSession session) =>
        await session.Number("""SELECT (to_regclass('"entity-data".document_file') IS NOT NULL)::int""")==1;

    public Task<ArchiveFile> Document(int entity,Guid id,int revision) => ReadWith(async s=>
    {
        if (!definitions.ContainsKey(entity) || revision<0 || !await SupportsFiles(s))return null;
        await s.EnsureVisible(NavigationId,entity);
        return (await s.Query("""
            SELECT f.document_id,f.display_name,f.byte_count,f.content_type,f.sha256
            FROM "entity-data".store r JOIN "entity-schema".entity e ON e.id=r.entity_id
            JOIN "entity-data"."store-version" v ON v.entity_id=r.entity_id AND v.record_id=r.id
                AND v.revision=CASE WHEN $3=0 THEN r.revision ELSE $3 END
            JOIN "entity-data".document_file f ON f.document_id=v.document_id
            WHERE r.entity_id=$1 AND r.id=$2 AND e.entity_type_id=3 AND NOT r.deleted
            """,r=>new ArchiveFile(r.GetGuid(0),r.GetString(1),r.GetInt32(2),r.GetString(3),r.GetString(4)),entity,id,revision))
            .SingleOrDefault();
    });

    public async Task<ArchiveSession.Saved> Attach(IArchiveDocumentStore files,int entity,Guid id,
        int revision,int schema,string name,Stream source)
    {
        if(HistoricalEntity!=0 || !definitions.ContainsKey(entity) || revision<1 || schema<1)
            throw new ArgumentException("Choose a visible document and its current revision.");
        var file=await files.Stage(source,name,Cancellation);
        bool published=false;
        try
        {
            return await Commit(async session=>
            {
                if(!await SupportsFiles(session) || await session.Number("""
                    SELECT 1 FROM "entity-schema".entity WHERE id=$1 AND entity_type_id=3 AND NOT retired
                    """,entity)!=1)throw new ArgumentException("Document storage unavailable for this type.");
                var result=await session.Save(NavigationId,entity,new(id,revision,schema,new(),"Edit"),file.Id);
                files.Publish(file.Id);
                published=true;
                await session.Execute("""
                    INSERT INTO "entity-data".document_file VALUES ($1,$2,$3,$4,$5)
                    """,file.Id,file.Name,file.Size,file.Type,file.Sha256);
                return result;
            });
        }
        catch
        {
            // A lost commit response must never remove an attachment that PostgreSQL accepted.
            if(!published)files.Discard(file.Id,false);
            else
            {
                await using var connection=await Database.OpenConnectionAsync(CancellationToken.None);
                var check=new ArchiveSession(connection,CancellationToken.None);
                if(await check.Number("""SELECT count(*) FROM "entity-data".document_file WHERE document_id=$1""",file.Id)==0)
                    files.Discard(file.Id,true);
            }
            throw;
        }
    }
}
