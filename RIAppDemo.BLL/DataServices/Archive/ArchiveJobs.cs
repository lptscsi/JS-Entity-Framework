using Npgsql;
using System;
using System.Linq;
using System.Collections.Generic;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace RIAppDemo.BLL.DataServices.Archive;

public sealed partial class ArchiveSession
{
    /// <summary>
    /// Converts snapshots to the target generation and prevents an older replay from overwriting a newer
    /// revision.
    /// </summary>
    internal async Task StoreProjection(int entity,int generation,IReadOnlyList<ArchiveDefinition> versions,IEnumerable<Snapshot> rows)
    {
        var target=versions[^1];
        var payload=rows.Select(row=>{
            var projected=ArchiveDefinition.Project(versions,row.Schema,row.Attributes);
            return new {id=row.Id,rev=row.Revision,stored=row.Schema,doc=row.Document,deleted=row.Deleted,
                attrs=projected.Values,issues=projected.Issues,
                label=projected.Values[target.Display.Id]?.ToString() ??
                    row.Attributes[versions[row.Schema-1].Display.Id]?.ToString()};
        });
        await Execute("""
            INSERT INTO "entity-data"."store-current" AS p
                (entity_id,generation,record_id,revision,schema_revision,published,attributes,document_id,deleted,label,searchable,issues)
            SELECT $1,$2,id,rev,stored,$3,attrs,doc,deleted,label,
                lower(coalesce((SELECT string_agg(value,' ' ORDER BY key) FROM jsonb_each_text(attrs)),'')),issues
            FROM jsonb_to_recordset($4::jsonb) AS r(id uuid,rev int,stored int,doc uuid,deleted boolean,attrs jsonb,issues jsonb,label text)
            ON CONFLICT (entity_id,generation,record_id) DO UPDATE SET
                revision=excluded.revision,schema_revision=excluded.schema_revision,attributes=excluded.attributes,
                document_id=excluded.document_id,deleted=excluded.deleted,label=excluded.label,
                searchable=excluded.searchable,issues=excluded.issues
            WHERE p.revision<=excluded.revision
            """,entity,generation,target.Revision,JsonSerializer.Serialize(payload));
    }

    /// <summary>Queues a superseded generation for cleanup and removes its outstanding work.</summary>
    private async Task RetireJob(int entity)
    {
        await Execute("""
            WITH old AS (DELETE FROM "entity-data".jobs WHERE entity_id=$1 RETURNING entity_id,generation)
            INSERT INTO "entity-data".obsolete SELECT * FROM old
            """,entity);
    }

    /// <summary>Controls the durable projection job for one entity and returns its latest checkpoint and stage.</summary>
    internal async Task<object> Job(int entity,string action,Guid expected)
    {
        if(action is "start" or "repair")
        {
            var repair=action=="repair";
            var draft=(await Drafts(entity)).SingleOrDefault();
            var versions=await Definitions(entity);
            if(repair)
            {
                if(draft!=null || versions.Count==0) throw DraftConflict();
                if(await Number("""SELECT 1 FROM "entity-data".jobs WHERE entity_id=$1""",entity)!=0)
                    throw DraftConflict();
            }
            else
            {
                if(draft==null || draft.Token!=expected || draft.BaseRevision!=versions.Count) throw DraftConflict();
                var next=new ArchiveDefinition(versions.Count+1,draft.Name,draft.Fields.ToJsonString());
                next.CheckTransition(versions.LastOrDefault());
                foreach(var column in next.Columns)
                    if(ArchiveIndex.Policy(next,column)=="trigram" && !await Trigram())
                        throw new ArgumentException("Enable the PostgreSQL pg_trgm extension first.");
            }
            await Execute("""
                INSERT INTO "entity-data".jobs(entity_id,token,repair) VALUES ($1,$2,$3)
                ON CONFLICT (entity_id) DO NOTHING
                """,entity,expected,repair);
        }
        else if(action is "cancel" or "resume")
        {
            if(await Number("""
                UPDATE "entity-data".jobs SET stage=$3,error=null,heartbeat=now()
                WHERE entity_id=$1 AND token=$2 AND
                    (($3='Paused' AND stage IN ('Scanning','Indexing')) OR
                     ($3='Scanning' AND stage IN ('Paused','Failed'))) RETURNING entity_id
                """,entity,expected,action=="cancel"?"Paused":"Scanning")==0) throw DraftConflict();
        }
        else if(action!="status")throw new ArgumentException("Unknown job action.");
        return (await Query("""
            SELECT generation,stage,processed,total,error,started,heartbeat,token,repair FROM "entity-data".jobs WHERE entity_id=$1
            """,r=>(object)new {generation=r.GetInt32(0),stage=r.GetString(1),processed=r.GetInt32(2),total=r.GetInt32(3),
                error=r.IsDBNull(4)?null:"Projection failed. Review the draft and database configuration.",started=r.GetDateTime(5),heartbeat=r.GetDateTime(6),
                token=r.GetGuid(7),repair=r.GetBoolean(8)},entity)).SingleOrDefault()??new {stage="Idle"};
    }

    /// <summary>Checks for the optional PostgreSQL extension used by substring indexes.</summary>
    internal async Task<bool> Trigram()=>await Number("SELECT 1 FROM pg_extension WHERE extname='pg_trgm'")==1;

    /// <summary>
    /// Loads the published conversion chain and appends the matching draft unless rebuilding the active
    /// form.
    /// </summary>
    private async Task<List<ArchiveDefinition>> Target(int entity,bool repair,Guid expected)
    {
        var versions=await Definitions(entity);
        if(!repair)
        {
            var draft=(await Drafts(entity)).SingleOrDefault()??throw DraftConflict();
            if(draft.Token!=expected || draft.BaseRevision!=versions.Count)throw DraftConflict();
            versions.Add(new(versions.Count+1,draft.Name,draft.Fields.ToJsonString()));
        }
        return versions;
    }

    /// <summary>
    /// Replays pending writes or scans the next 500 identities. The caller commits projected rows and
    /// checkpoint together.
    /// </summary>
    internal async Task Scan(int entity,int generation,Guid? checkpoint,bool repair,Guid expected)
    {
        var versions=await Target(entity,repair,expected);
        if(checkpoint==null)
            await Execute("""
                UPDATE "entity-data".jobs SET total=(SELECT count(*) FROM "entity-data".store WHERE entity_id=$1)
                WHERE generation=$2
                """,entity,generation);
        // Claim dirty IDs in the same transaction as their projection. A racing writer requeues after commit.
        var dirty=await Query("""
            DELETE FROM "entity-data".pending WHERE generation=$1 AND record_id IN
              (SELECT record_id FROM "entity-data".pending WHERE generation=$1 ORDER BY record_id LIMIT 500)
            RETURNING record_id
            """,r=>r.GetGuid(0),generation);
        // Limit identities before joining snapshots. Combining seek and replay with OR forces a bitmap scan.
        var predicate = dirty.Count > 0 ? "id=ANY($2)" : checkpoint.HasValue ? "id>$2" : "true";
        object[] parameters = dirty.Count > 0 ? [entity, dirty.ToArray()] :
            checkpoint.HasValue ? [entity, checkpoint.Value] : [entity];
        var rows=await Query($"""
            WITH batch AS MATERIALIZED (
                SELECT id,entity_id,revision,deleted FROM "entity-data".store
                WHERE entity_id=$1 AND {predicate} ORDER BY id LIMIT 500
            )
            SELECT s.id,v.revision,v.schema_revision,v.document_id,v.attributes::text,s.deleted
            FROM batch s JOIN "entity-data"."store-version" v
              ON (v.entity_id,v.record_id,v.revision)=(s.entity_id,s.id,s.revision)
            ORDER BY s.id
            """,r=>new Snapshot(r.GetGuid(0),r.GetInt32(1),r.GetInt32(2),r.GetGuid(3),
                JsonNode.Parse(r.GetString(4)).AsObject(),r.GetBoolean(5)),parameters);
        if(rows.Count>0)await StoreProjection(entity,generation,versions,rows);
        await Execute("""
            UPDATE "entity-data".jobs SET heartbeat=clock_timestamp(),checkpoint=$2,processed=processed+$3,stage=$4
            WHERE generation=$1 AND stage='Scanning'
            """,generation,dirty.Count>0||rows.Count==0?checkpoint:rows[^1].Id,dirty.Count==0?rows.Count:0,
            rows.Count==0?"Indexing":"Scanning");
    }

    /// <summary>Builds partition-local indexes outside the publication transaction and retries incomplete builds.</summary>
    private async Task BuildIndexes(int entity,int generation,ArchiveDefinition target)
    {
        foreach(var col in target.Columns)
        {
            string policy=ArchiveIndex.Policy(target,col);
            if(policy=="")continue;
            string name=$"archive_{entity}_{generation}_{Guid.Parse(col.Id):N}";
            var (field,_)=ArchiveIndex.Expression(col,"");
            string method=policy switch {
                "trigram"=>$"USING gin (({field}) gin_trgm_ops)",
                "fulltext"=>$"USING gin (to_tsvector('simple'::regconfig,{field}))",
                _=>$"(({field}),record_id)"
            };
            await DropIndexes(entity,generation,name);
            await using var ddl=connection.CreateCommand();
            ddl.CommandTimeout=0;
            ddl.CommandText=$"""
                CREATE INDEX CONCURRENTLY IF NOT EXISTS {name} ON "entity-data".current_{entity}
                {method} WHERE generation={generation} AND NOT deleted AND status<>'Correction'
                """;
            await ddl.ExecuteNonQueryAsync(token);
        }
    }

    /// <summary>Removes obsolete indexes for one generation or an invalid named index before retrying its build.</summary>
    private async Task DropIndexes(int entity,int generation,string invalid=null)
    {
        var names=await Query("""
            SELECT c.relname FROM pg_class c JOIN pg_index i ON i.indexrelid=c.oid
            WHERE c.relnamespace='"entity-data"'::regnamespace AND starts_with(c.relname::text,$1)
                AND ($2='' OR (c.relname::text=$2 AND NOT i.indisvalid))
            """,r=>r.GetString(0),$"archive_{entity}_{generation}_",invalid??"");
        foreach(var name in names)
            await Execute($"DROP INDEX CONCURRENTLY IF EXISTS \"entity-data\".{new NpgsqlCommandBuilder().QuoteIdentifier(name)}");
    }

    /// <summary>Switches the entity to the prepared generation and schedules cleanup of the previous projection.</summary>
    private async Task Activate(int entity,int generation)
    {
        await Execute("""
            INSERT INTO "entity-data".obsolete SELECT id,generation FROM "entity-schema".entity WHERE id=$1
            """,entity);
        await Execute("""UPDATE "entity-schema".entity SET generation=$2 WHERE id=$1""",entity,generation);
        await Execute("""DELETE FROM "entity-data".jobs WHERE entity_id=$1""",entity);
    }

    /// <summary>
    /// Verifies source revisions and prepares a preview under the write lock. New writes return the job to
    /// scanning. Repairs can activate immediately.
    /// </summary>
    internal async Task Finish(int entity,int generation,bool repair,Guid expected,bool inTransaction=false)
    {
        var versions=await Target(entity,repair,expected);
        if(!inTransaction)await BuildIndexes(entity,generation,versions[^1]);
        var summary=(await Query("""
            SELECT count(*),count(*) FILTER(WHERE NOT deleted),count(*) FILTER(WHERE NOT deleted AND status='Correction')
            FROM "entity-data"."store-current" WHERE entity_id=$1 AND generation=$2
            """,r=>(all:r.GetInt32(0),total:r.GetInt32(1),affected:r.GetInt32(2)),entity,generation)).Single();
        var issues=await Query("""
            WITH failures AS (
                SELECT record_id,i,i->>'Reason' reason FROM "entity-data"."store-current"
                CROSS JOIN LATERAL jsonb_array_elements(issues) i
                WHERE entity_id=$1 AND generation=$2 AND NOT deleted AND status='Correction'
            )
            SELECT reason,count(*),jsonb_agg(jsonb_build_object('record',record_id,'issue',i) ORDER BY record_id)
                FILTER(WHERE n<=3)::text
            FROM (SELECT *,row_number() OVER(PARTITION BY reason ORDER BY record_id) n FROM failures) t
            GROUP BY reason ORDER BY count(*) DESC LIMIT 50
            """,r=>new {reason=r.GetString(0),count=r.GetInt32(1),samples=JsonNode.Parse(r.GetString(2))},entity,generation);
        var mismatch=await Number("""
            SELECT 1 FROM "entity-data".store s LEFT JOIN "entity-data"."store-current" p
              ON p.entity_id=s.entity_id AND p.record_id=s.id AND p.generation=$2
            WHERE s.entity_id=$1 AND p.revision IS DISTINCT FROM s.revision LIMIT 1
            """,entity,generation);
        await using var tx=inTransaction?null:await connection.BeginTransactionAsync(token);
        await Execute("SELECT pg_advisory_xact_lock(20270101)");
        if(await Number("""SELECT 1 FROM "entity-data".jobs WHERE generation=$1 AND stage='Indexing'""",generation)==0)return;
        if(await Dirty(generation))
            await Execute("""UPDATE "entity-data".jobs SET stage='Scanning' WHERE generation=$1""",generation);
        else if(mismatch!=0) throw new InvalidOperationException("Projection verification failed.");
        else if(repair)await Activate(entity,generation);
        else
            await Execute("""
                UPDATE "entity-data".jobs SET stage='Ready',processed=$2,total=$2,heartbeat=now(),summary=$3::jsonb,
                 preview=(SELECT coalesce(max(change_id),0) FROM "entity-data"."store-version" WHERE entity_id=$4)
                WHERE generation=$1
                """,generation,summary.all,JsonSerializer.Serialize(new {summary.total,summary.affected,groups=issues}),entity);
        if(tx!=null)await tx.CommitAsync(token);
    }

    /// <summary>Reports whether writes still need replay before this generation can be published.</summary>
    private async Task<bool> Dirty(int generation)=>await Number("""
        SELECT 1 FROM "entity-data".pending WHERE generation=$1 LIMIT 1
        """,generation)==1;

    /// <summary>
    /// Claims one unit of projection or cleanup work using a session lock. Returns false when idle or
    /// another worker owns the lock.
    /// </summary>
    public static async Task<bool> Work(NpgsqlDataSource database,CancellationToken cancellation,Action<int> repaired=null)
    {
        await using var conn=await database.OpenConnectionAsync(cancellation);
        var s=new ArchiveSession(conn,cancellation);
        // A session lock automatically expires on disconnect, including during concurrent DDL.
        if(await s.Number("SELECT CASE WHEN pg_try_advisory_lock(20270102) THEN 1 ELSE 0 END")==0)return false;
        try
        {
            var job=(await s.Query("""
                SELECT entity_id,generation,checkpoint,repair,token,stage FROM "entity-data".jobs j
                WHERE stage IN ('Scanning','Indexing') OR (stage='Ready' AND EXISTS
                  (SELECT FROM "entity-data".pending WHERE generation=j.generation))
                ORDER BY heartbeat LIMIT 1
                """,r=>(entity:r.GetInt32(0),gen:r.GetInt32(1),pos:r.IsDBNull(2)?(Guid?)null:r.GetGuid(2),repair:r.GetBoolean(3),key:r.GetGuid(4),stage:r.GetString(5)))).SingleOrDefault();
            if(job.entity==0)
            {
                var old=(await s.Query("""SELECT entity_id,generation FROM "entity-data".obsolete LIMIT 1""",
                    r=>(entity:r.GetInt32(0),gen:r.GetInt32(1)))).SingleOrDefault();
                if(old.entity==0)
                {
                    if(await s.Number("""SELECT (to_regprocedure('"entity-data".count_batch()') IS NOT NULL)::int""")==0)
                        return false;
                    if(await s.Number("""SELECT "entity-data".count_batch()::int""")==1)return true;
                    return await s.Number("""SELECT (to_regprocedure('"entity-data".event_batch()') IS NOT NULL)::int""")==1
                        && await s.Number("""SELECT "entity-data".event_batch()::int""")==1;
                }
                await s.DropIndexes(old.entity,old.gen);
                if(await s.Number("""
                    WITH removed AS (DELETE FROM "entity-data"."store-current" WHERE entity_id=$1 AND generation=$2
                      AND record_id IN (SELECT record_id FROM "entity-data"."store-current" WHERE entity_id=$1 AND generation=$2 LIMIT 2000)
                      RETURNING 1) SELECT count(*) FROM removed
                    """,old.entity,old.gen)==0)
                    await s.Execute("""DELETE FROM "entity-data".obsolete WHERE entity_id=$1 AND generation=$2""",old.entity,old.gen);
                return true;
            }
            try
            {
                if(job.stage=="Indexing")
                {
                    await s.Finish(job.entity,job.gen,job.repair,job.key);
                    if(job.repair && repaired!=null && await s.Number("""
                        SELECT 1 FROM "entity-schema".entity WHERE id=$1 AND generation=$2
                        """,job.entity,job.gen)==1)repaired(job.entity);
                }
                else
                {
                    await using var tx=await conn.BeginTransactionAsync(cancellation);
                    if(await s.Number("""
                        UPDATE "entity-data".jobs SET stage='Scanning' WHERE generation=$1 AND stage IN ('Ready','Scanning')
                        RETURNING entity_id
                        """,job.gen)>0)
                        await s.Scan(job.entity,job.gen,job.pos,job.repair,job.key);
                    await tx.CommitAsync(cancellation);
                }
            }
            catch(Exception e) when(!cancellation.IsCancellationRequested)
            {
                await s.Execute("""
                    UPDATE "entity-data".jobs SET stage='Failed',error=$2 WHERE generation=$1 AND stage<>'Paused'
                    """,job.gen,e is PostgresException pg?pg.MessageText:e.Message);
            }
            return true;
        }
        finally {await s.Execute("SELECT pg_advisory_unlock(20270102)");}
    }
}
