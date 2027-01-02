using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;

namespace RIAppDemo.BLL.DataServices.Archive;

public sealed partial class ArchiveSession
{
    /// <summary>
    /// Creates, moves or logically deletes a relationship using its expected revision. Unchanged endpoints
    /// keep their revision.
    /// </summary>
    internal async Task<(int Id,int Revision)> Edge(int nav,int link,int id,int expected,Guid source,Guid target,bool remove)
    {
        if (!remove)
        {
            RecordKey(source);
            RecordKey(target);
        }
        if (expected==0 && !remove)
        {
            int created = await Number("""
                INSERT INTO "entity-data"."record-link"(link_id,source_type,target_type,source_id,target_id)
                SELECT id,source_id,target_id,$3,$4 FROM "entity-schema"."entity-link"
                WHERE navigation_id=$1 AND id=$2 AND NOT retired RETURNING id
                """,nav,link,source,target);
            if (created>0) return (created,1);
        }
        else
        {
            var current = (await Query("""
                SELECT e.source_id,e.target_id FROM "entity-data"."record-link" e
                JOIN "entity-schema"."entity-link" l ON l.id=e.link_id
                WHERE l.navigation_id=$1 AND l.id=$2 AND e.id=$3 AND e.revision=$4 AND NOT (l.retired OR e.deleted)
                """,r => (Source:r.GetGuid(0), Target:r.GetGuid(1)),nav,link,id,expected)).SingleOrDefault();
            if (current.Source!=Guid.Empty)
            {
                if (!remove && current==(source,target)) return (id,expected);
                int revision = await Number("""
                    UPDATE "entity-data"."record-link" SET source_id=$3,target_id=$4,deleted=$5,revision=revision+1
                    WHERE id=$1 AND revision=$2 AND NOT deleted RETURNING revision
                    """,id,expected,remove ? current.Source : source,remove ? current.Target : target,remove);
                if (revision>0) return (id,revision);
            }
        }
        throw new InvalidOperationException($"LinkConflict: relationship {link}, row {id}. Reload and compare.");
    }

    /// <summary>
    /// Combines attribute changes and link events, including moves away from this record. Each event uses
    /// the record state visible at that change.
    /// </summary>
    internal async Task<object> History(int nav,int entity,Guid id,int offset,long? before=null,bool lazy=false)
    {
        await EnsureVisible(nav,entity);
        if(before<=0 || before!=null && offset!=0)throw new ArgumentException("Invalid history cursor.");
        var indexed=lazy && await Number("""SELECT (to_regclass('"entity-data".endpoint_progress') IS NOT NULL)::int""")==1
            && await Number("""SELECT ready::int FROM "entity-data".endpoint_progress""")==1;
        var events=indexed ? """
                (SELECT DISTINCT change_id FROM "entity-data"."store-version"
                 WHERE entity_id=$1 AND record_id=$2 AND change_id<$5 ORDER BY change_id DESC LIMIT 21+$4)
                UNION
                (SELECT change_id FROM "entity-data".endpoint_event
                 WHERE navigation_id=$3 AND kind=$1 AND record_id=$2 AND change_id<$5 ORDER BY change_id DESC LIMIT 21+$4)
            """ : """
                SELECT change_id FROM "entity-data"."store-version" WHERE entity_id=$1 AND record_id=$2
                UNION
                SELECT change_id FROM "entity-data"."edge-version"
                WHERE navigation_id=$3 AND ((source_type=$1 AND source_id=$2) OR (target_type=$1 AND target_id=$2))
                UNION
                -- Include the change that moved an edge away from this record.
                SELECT successor.change_id FROM "entity-data"."edge-version" prior
                JOIN "entity-data"."edge-version" successor
                  ON successor.edge_id=prior.edge_id AND successor.revision=prior.revision+1
                WHERE prior.navigation_id=$3 AND successor.navigation_id=$3 AND
                      ((prior.source_type=$1 AND prior.source_id=$2) OR (prior.target_type=$1 AND prior.target_id=$2))
            """;
        var entries = await Query($"""
            WITH events AS (
                SELECT change_id FROM ({events}) all_events WHERE change_id<$5
                ORDER BY change_id DESC LIMIT 21 OFFSET $4
            )
            SELECT c.id,c.changed_at,c.actor,c.reason,v.revision,v.schema_revision,v.attributes::text,
                   v.document_id,CASE WHEN v.change_id=c.id THEN v.operation ELSE 'Relationships' END,v.restored_from
            FROM events JOIN "entity-data".changes c ON c.id=events.change_id
            JOIN LATERAL (SELECT * FROM "entity-data"."store-version" WHERE entity_id=$1 AND record_id=$2
                          AND change_id<=c.id ORDER BY change_id DESC,revision DESC LIMIT 1) v ON true ORDER BY c.id DESC
            """,r => new
            {
                change=r.GetInt64(0),at=r.GetDateTime(1),actor=r.GetString(2),reason=r.IsDBNull(3)?null:r.GetString(3),
                revision=r.GetInt32(4),schema=r.GetInt32(5),values=JsonNode.Parse(r.GetString(6)),document=r.GetGuid(7),
                operation=r.GetString(8),restoredFrom=r.IsDBNull(9)?(int?)null:r.GetInt32(9)
            },entity,id,nav,Math.Max(offset,0),before??long.MaxValue);
        var page = new List<object>();
        foreach (var entry in entries.Take(20))
        {
            var edges = lazy ? new List<object>() : await HistoricalEdges(nav,entity,id,entry.change,0);
            page.Add(new { entry,edges,deferred=lazy });
        }
        return new { page, more=entries.Count>20 };
    }

    /// <summary>
    /// Pages the links still attached at the requested change and resolves each endpoint's label from its
    /// historical definition.
    /// </summary>
    internal Task<List<object>> HistoricalEdges(int nav,int entity,Guid id,long change,int after) =>
        Query("""
            WITH candidates AS (
              (SELECT e.* FROM "entity-data"."edge-version" e
               WHERE navigation_id=$1 AND source_type=$3 AND source_id=$4 AND change_id<=$2 AND edge_id>$5 AND operation<>'Delete'
               AND NOT EXISTS (SELECT FROM "entity-data"."edge-version" later WHERE later.edge_id=e.edge_id
                               AND later.revision=e.revision+1 AND later.change_id<=$2)
               ORDER BY edge_id LIMIT 50)
              UNION ALL
              (SELECT e.* FROM "entity-data"."edge-version" e
               WHERE navigation_id=$1 AND target_type=$3 AND target_id=$4 AND change_id<=$2 AND edge_id>$5 AND operation<>'Delete'
               AND (source_type<>$3 OR source_id<>$4)
               AND NOT EXISTS (SELECT FROM "entity-data"."edge-version" later WHERE later.edge_id=e.edge_id
                               AND later.revision=e.revision+1 AND later.change_id<=$2)
               ORDER BY edge_id LIMIT 50)
            ), neighbors AS MATERIALIZED (
                SELECT e.edge_id,e.relation,e.source_type=$3 AND e.source_id=$4 AS outgoing,
                       CASE WHEN e.source_type=$3 AND e.source_id=$4 THEN e.target_type ELSE e.source_type END AS kind,
                       CASE WHEN e.source_type=$3 AND e.source_id=$4 THEN e.target_id ELSE e.source_id END AS other
                FROM candidates e
                ORDER BY e.edge_id LIMIT 50
            )
            SELECT n.relation,n.outgoing,d.name,n.other,v.attributes->>(f->>'fieldId'),n.edge_id
            FROM neighbors n JOIN LATERAL (
                SELECT * FROM "entity-data"."store-version" WHERE entity_id=n.kind AND record_id=n.other
                AND change_id<=$2 ORDER BY change_id DESC,revision DESC LIMIT 1
            ) v ON true JOIN "entity-schema"."entity-version" d ON d.entity_id=n.kind AND d.revision=v.schema_revision
            LEFT JOIN LATERAL jsonb_array_elements(d.fields) f ON f->>'display'='true'
            ORDER BY n.edge_id
            """, r => (object)new { relation=r.GetString(0),outgoing=r.GetBoolean(1),entity=r.GetString(2),
                id=r.GetGuid(3),label=r.IsDBNull(4)?null:r.GetString(4),edge=r.GetInt32(5) },nav,change,entity,id,after);
}
