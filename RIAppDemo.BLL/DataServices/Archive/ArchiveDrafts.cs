using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;

namespace RIAppDemo.BLL.DataServices.Archive;

public sealed partial class ArchiveSession
{
    /// <summary>Represents the editable successor of a published revision. A zero base denotes a new entity.</summary>
    public record Draft(int Entity, string Name, int Kind, int BaseRevision, Guid Token, JsonArray Fields);
    /// <summary>Binds approval to the draft token, base revision, preview watermark and number of affected records.</summary>
    public record Confirm(int BaseRevision, Guid Token, long Preview, int Acknowledged);
    /// <summary>Associates a conversion issue with the record shown in a preview sample.</summary>
    public record Failure(Guid Record, ConversionIssue Issue);

    /// <summary>Loads one editable form or all pending forms when the entity ID is zero.</summary>
    internal Task<List<Draft>> Drafts(int entity=0) => Query("""
        SELECT e.id,d.name,e.entity_type_id,coalesce(d.base_revision,0),d.edit_token,d.fields::text
        FROM "entity-schema".draft d JOIN "entity-schema".entity e ON e.id=d.entity_id
        WHERE ($1=0 OR e.id=$1) ORDER BY e.id
        """,r => new Draft(r.GetInt32(0),r.GetString(1),r.GetInt32(2),r.GetInt32(3),r.GetGuid(4),
            JsonNode.Parse(r.GetString(5)).AsArray()),entity);

    /// <summary>Signals that the caller must refresh its view before changing or publishing a draft.</summary>
    private static InvalidOperationException DraftConflict() =>
        new("SchemaConflict: the draft or published version changed. Reload and compare.");

    /// <summary>
    /// Verifies the base and edit token, preserves known field identities and retires superseded preview
    /// work.
    /// </summary>
    internal async Task<Draft> SaveDraft(Draft input)
    {
        int entity = input.Entity;
        string name = input.Name.Trim();
        if (name.Length is <1 or >63) throw new ArgumentException("Enter a name of 1 to 63 characters.");
        if (entity==0)
            entity = await Number("""
                INSERT INTO "entity-schema".entity(name,entity_type_id) VALUES ($1,$2) RETURNING id
                """,name,input.Kind);
        var current = (await Drafts(entity)).SingleOrDefault();
        var versions = await Definitions(entity);
        if ((current?.Token ?? Guid.Empty)!=input.Token || versions.Count!=input.BaseRevision ||
            await Number("""
                SELECT id FROM "entity-schema".entity WHERE id=$1 AND entity_type_id=$2 AND NOT retired
                """,entity,input.Kind)==0) throw DraftConflict();

        var known = versions.LastOrDefault()?.Columns.Select(c => c.Id).ToHashSet() ?? [];
        if (current!=null)
            foreach (var f in current.Fields.Skip(1)) known.Add(f["fieldId"].ToString());
        foreach (var f in input.Fields.Skip(1))
            if (f["fieldId"] != null && !known.Contains(f["fieldId"].ToString()) &&
                !versions.Any(v => v.Columns.Any(c => c.Id == f["fieldId"].ToString() &&
                    c.Field.fieldName == f["fieldName"]?.ToString() && c.Field.dataType.ToString() == f["dataType"]?.ToString())))
                throw new ArgumentException("Unknown field identifier. Add a new field instead.");
        var draft = new ArchiveDefinition(versions.Count+1,name,input.Fields.ToJsonString(),true);
        await RetireJob(entity);
        await Execute("""
            INSERT INTO "entity-schema".draft(entity_id,name,base_revision,fields) VALUES ($1,$2,nullif($3,0),$4::jsonb)
            ON CONFLICT (entity_id) DO UPDATE SET name=excluded.name,fields=excluded.fields,edit_token=gen_random_uuid()
            """,entity,name,versions.Count,draft.Metadata.ToJsonString());
        return (await Drafts(entity)).Single();
    }

    /// <summary>Retires the preview and removes an unpublished entity when its only draft is discarded.</summary>
    internal async Task<bool> Discard(int entity, Guid tokenValue)
    {
        if (await Number("""
            DELETE FROM "entity-schema".draft WHERE entity_id=$1 AND edit_token=$2 RETURNING entity_id
            """,entity,tokenValue)==0) throw DraftConflict();
        await RetireJob(entity);
        await Execute("""DELETE FROM "entity-schema".entity WHERE id=$1 AND published_revision IS NULL""",entity);
        return true;
    }

    /// <summary>
    /// Reads a completed projection summary. With confirmation, publishes the matching definition and
    /// switches generations atomically.
    /// </summary>
    internal async Task<object> Preview(int entity,Confirm confirm=null)
    {
        var draft = (await Drafts(entity)).SingleOrDefault() ?? throw DraftConflict();
        var versions = await Definitions(entity);
        if (versions.Count!=draft.BaseRevision) throw DraftConflict();
        var next = new ArchiveDefinition(versions.Count+1,draft.Name,draft.Fields.ToJsonString());
        next.CheckTransition(versions.LastOrDefault());
        versions.Add(next);
        var job=(await Query("""
            SELECT generation,preview,summary::text FROM "entity-data".jobs
            WHERE entity_id=$1 AND token=$2 AND stage='Ready'
            """,r=>(generation:r.GetInt32(0),preview:r.GetInt64(1),summary:JsonNode.Parse(r.GetString(2))),entity,draft.Token)).SingleOrDefault();
        if(job.generation==0 || await Dirty(job.generation))throw DraftConflict();
        var preview=job.preview;
        var affected=job.summary["affected"].GetValue<int>();
        if (confirm!=null)
        {
            if (confirm.Token!=draft.Token || confirm.BaseRevision!=draft.BaseRevision ||
                confirm.Preview!=preview || confirm.Acknowledged!=affected) throw DraftConflict();
            await Execute("""
                INSERT INTO "entity-schema"."entity-version"(entity_id,revision,name,entity_type_id,fields)
                VALUES ($1,$2,$3,$4,$5::jsonb)
                """,entity,next.Revision,next.Name,draft.Kind,next.Metadata.ToJsonString());
            await Execute("""
                UPDATE "entity-schema".entity SET name=$2,published_revision=$3 WHERE id=$1
                """,entity,next.Name,next.Revision);
            await Activate(entity,job.generation);
            await Execute("""DELETE FROM "entity-schema".draft WHERE entity_id=$1""",entity);
        }
        return new {draft,preview,affected,total=job.summary["total"],groups=job.summary["groups"]};
    }
}
