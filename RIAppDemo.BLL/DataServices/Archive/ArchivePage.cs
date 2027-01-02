using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using RIAPP.DataService.Core.Types;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Security.Cryptography;
using System.Threading.Tasks;

namespace RIAppDemo.BLL.DataServices.Archive;

public partial class ArchiveService
{
    /// <summary>Describes a page's search, relationship direction, cursor and expected schema and generation.</summary>
    private record Scope(string Search="", int Link=0, Guid? Parent=null, bool Incoming=false,
        string Cursor=null, bool Back=false, int Generation=0, int? Offset=null, int Schema=0,string Field=null,
        string Match=null,string Through=null,bool Counts=false,Guid? Anchor=null, ArchiveQuery Advanced=null);
    internal sealed record ArchiveInput(string Search="", int Link=0, Guid? Parent=null, bool Incoming=false,
        int Generation=0, int Schema=0, string Field=null,bool Last=false,string Match=null,string Through=null,
        bool Counts=false, Guid? Anchor=null, ArchiveQuery Advanced=null);

    private Scope ReadScope(QueryRequest request, string legacy)
    {
        if (request.page == null && request.extensions == null)
            return string.IsNullOrEmpty(legacy) ? new Scope() : JsonSerializer.Deserialize<Scope>(legacy, JsonSerializerOptions.Web)
                ?? throw new ArgumentException("Missing page scope.");
        if (legacy != null || request.page == null || request.pageIndex != 0)
            throw new ArgumentException("Use one paging protocol.");
        if (request.metadataVersion != MetadataVersion)
            throw new InvalidOperationException("SchemaConflict: refresh archive.");
        request.page.Validate(request.pageSize, request.pageCount, 100, 10000);
        var input = request.Bind<ArchiveInput>();
        if (input.Link < 0 || input.Generation < 0 || input.Schema < 0 ||
            (input.Link == 0) != (input.Parent == null) || input.Incoming && input.Link == 0 ||
            input.Link != 0 && (HistoricalEntity != 0 || links.ContainsKey(request.dbSetName)))
            throw new ArgumentException("Invalid relationship scope.");
        if(input.Last && (input.Link==0 || request.page.cursor!=null || request.page.offset!=null))
            throw new ArgumentException("Last requires an unpositioned branch.");
        return new Scope(input.Search,input.Link,input.Parent,input.Incoming,request.page.cursor,
            input.Last || request.page.direction=="backward",input.Generation,request.page.offset,input.Schema,input.Field,
            input.Match,input.Through,input.Counts,input.Anchor,input.Advanced);
    }
    /// <summary>Binds a sort value and record ID to the query context and traversal direction.</summary>
    private record Boundary(string Context,string Id,string Value,bool Back);
    /// <summary>Signs cursors for this API process. A restart invalidates previously issued cursors.</summary>
    private static readonly byte[] signingKey = RandomNumberGenerator.GetBytes(32);
    /// <summary>Encodes a page boundary with an authentication tag to detect changes by the caller.</summary>
    private static string Sign(Boundary boundary)
    {
        var bytes=JsonSerializer.SerializeToUtf8Bytes(boundary);
        return Convert.ToBase64String(bytes.Concat(HMACSHA256.HashData(signingKey,bytes)).ToArray());
    }

    /// <summary>Validates the signature, query context and direction before using a cursor as a seek boundary.</summary>
    private static Boundary Decode(string cursor,string context,bool back)
    {
        if (cursor.Length<16384 && cursor.Length>44)
        {
            byte[] bytes;
            try { bytes = Convert.FromBase64String(cursor); }
            catch (FormatException) { throw new ArgumentException("Page expired. Refresh the list."); }
            if (bytes.Length <= 32) throw new ArgumentException("Page expired. Refresh the list.");
            if (CryptographicOperations.FixedTimeEquals(bytes[^32..],HMACSHA256.HashData(signingKey,bytes[..^32])))
            {
                var boundary=JsonSerializer.Deserialize<Boundary>(bytes[..^32]);
                if (boundary.Context==context && boundary.Back==back) return boundary;
            }
        }
        throw new ArgumentException("Page expired. Refresh the list.");
    }

    /// <summary>
    /// Validates the requested link direction and restricts the page to active links from the selected
    /// parent.
    /// </summary>
    private string Relation(int entity,Scope scope,Func<object,string> param)
    {
        if (scope.Link==0 && scope.Parent==null) return "";
        if (scope.Parent==null || !links.TryGetValue($"Link{scope.Link}",out var l) ||
            entity!=(scope.Incoming?l.Source:l.Target)) throw new ArgumentException("Invalid relationship scope.");
        var from=scope.Incoming?"target_id":"source_id";
        var to=scope.Incoming?"source_id":"target_id";
        return $" AND EXISTS (SELECT FROM \"entity-data\".\"record-link\" e WHERE e.link_id={l.Id} AND NOT e.deleted AND e.{from}={param(ArchiveSession.RecordKey(scope.Parent.Value))} AND e.{to}=p.record_id)";
    }

    /// <summary>Pages deleted records or records awaiting correction by ID within the requested relationship scope.</summary>
    private async Task<List<object>> Queue(ArchiveSession s,int entity,bool deleted,Guid? after,string search,int link,Guid? parent,bool incoming)
    {
        List<object> args = [entity, after, search ?? ""];
        if (after.HasValue) ArchiveSession.RecordKey(after.Value);
        var relation=Relation(entity,new Scope(Link:link,Parent:parent,Incoming:incoming),
            value => { args.Add(value); return "$" + args.Count; });
        var state=deleted?"p.deleted":"NOT p.deleted AND p.status='Correction'";
        return await s.Query($"""
            SELECT p.record_id,p.revision,p.schema_revision,p.published,p.label,p.attributes::text,p.issues::text
            FROM "entity-data"."store-current" p JOIN "entity-schema".entity d ON d.id=p.entity_id AND p.generation=d.generation
            WHERE p.entity_id=$1 AND ($2::uuid IS NULL OR p.record_id>$2) AND {state} {relation}
            AND ($3='' OR strpos(lower(coalesce(p.label,'')||' #'||p.record_id),lower($3))>0)
            ORDER BY p.record_id LIMIT 50
            """, r=>(object)new {id=r.GetGuid(0),revision=r.GetInt32(1),schema=r.GetInt32(2),published=r.GetInt32(3),
                label=r.IsDBNull(4)?null:r.GetString(4),deleted,values=JsonNode.Parse(r.GetString(5)),
                issues=JsonSerializer.Deserialize<ConversionIssue[]>(r.GetString(6))},args.ToArray());
    }

    /// <summary>
    /// Loads a bounded sample of related IDs for every visible record in one query, including creator
    /// labels.
    /// </summary>
    private async Task<List<object>> Summaries(ArchiveSession s,int entity,Guid[] ids,bool counts)
    {
        if(ids.Length==0)return [];
        if(counts && await s.Number("""SELECT (to_regclass('"entity-data".collection_state') IS NOT NULL)::int""")==1)
            return await s.Query("""
                WITH directions AS (
                  SELECT id,false incoming,target_id other,relation FROM "entity-schema"."entity-link"
                  WHERE navigation_id=$1 AND source_id=$2 AND NOT retired
                  UNION ALL
                  SELECT id,true,source_id,relation FROM "entity-schema"."entity-link"
                  WHERE navigation_id=$1 AND target_id=$2 AND NOT retired
                )
                SELECT p.id,d.id,d.incoming,s.child,s.label,CASE WHEN st.ready THEN b.total END
                FROM unnest($3::uuid[]) p(id) CROSS JOIN directions d CROSS JOIN "entity-data".collection_state st
                LEFT JOIN "entity-data".branch_count b ON (b.epoch,b.link_id,b.incoming,b.parent)=(st.epoch,d.id,d.incoming,p.id)
                LEFT JOIN LATERAL (
                   SELECT e.target_id child,c.label FROM "entity-data"."record-link" e
                   JOIN "entity-schema".entity t ON t.id=d.other
                   JOIN "entity-data"."store-current" c ON (c.entity_id,c.generation,c.record_id)=(t.id,t.generation,e.target_id)
                   WHERE d.relation='created-by' AND NOT d.incoming AND NOT e.deleted AND e.link_id=d.id
                     AND e.source_id=p.id AND NOT c.deleted AND c.status<>'Correction'
                   ORDER BY e.target_id LIMIT 3
                ) s ON true
                WHERE NOT st.ready OR b.total>0
                """,r=>(object)new {parent=r.GetGuid(0),link=r.GetInt32(1),incoming=r.GetBoolean(2),
                    child=r.IsDBNull(3)?(Guid?)null:r.GetGuid(3),label=r.IsDBNull(4)?null:r.GetString(4),
                    total=r.IsDBNull(5)?(long?)null:r.GetInt64(5)},NavigationId,entity,ids);
        return await s.Query("""
            WITH directions AS (
               SELECT id, false incoming,target_id other,relation FROM "entity-schema"."entity-link"
               WHERE navigation_id=$1 AND source_id=$2 AND NOT retired
               UNION ALL
               SELECT id,true,source_id,relation FROM "entity-schema"."entity-link"
               WHERE navigation_id=$1 AND target_id=$2 AND NOT retired
            )
            SELECT parent,d.id,d.incoming,e.child,c.label FROM unnest($3::uuid[]) parent CROSS JOIN directions d
            JOIN "entity-schema".entity t ON t.id=d.other
            CROSS JOIN LATERAL (
                (SELECT target_id child FROM "entity-data"."record-link" WHERE NOT d.incoming AND NOT deleted
                  AND link_id=d.id AND source_id=parent ORDER BY target_id LIMIT 51)
                UNION ALL
                (SELECT source_id FROM "entity-data"."record-link" WHERE d.incoming AND NOT deleted
                  AND link_id=d.id AND target_id=parent ORDER BY source_id LIMIT 51)
            ) e
            LEFT JOIN "entity-data"."store-current" c ON d.relation='created-by' AND NOT d.incoming AND
               c.entity_id=d.other AND c.generation=t.generation AND c.record_id=e.child
            """,r=>(object)new {parent=r.GetGuid(0),link=r.GetInt32(1),incoming=r.GetBoolean(2),child=r.GetGuid(3),
                label=r.IsDBNull(4)?null:r.GetString(4)},NavigationId,entity,ids);
    }

    /// <summary>
    /// Executes a bounded record or link query in one repeatable-read snapshot. Returns continuation
    /// cursors, relationship summaries and an optional filtered count.
    /// </summary>
    internal async Task<QueryResult<Expando>> Page(QueryRequest request,string json)
    {
        var scope=ReadScope(request,json);
        int size=request.pageSize;
        if (scope == null) throw new ArgumentException("Missing page scope.");
        long offset=scope.Offset??(long)request.pageIndex*size;
        if(scope.Search==null || scope.Back && scope.Cursor==null && request.page==null || size is <1 or >100 || request.pageCount!=1 || request.pageIndex<0 || offset is <0 or >10000 ||
           (scope.Cursor!=null && offset!=0) || scope.Search.Length>200)
            throw new ArgumentException("Request one page of 1-100 rows. Use Next after 10,000 rows.");
        await using var connection=await Database.OpenConnectionAsync(Cancellation);
        await using var transaction=await connection.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead,Cancellation);
        var s=new ArchiveSession(connection,Cancellation);
        var set=request.dbSetName;
        links.TryGetValue(set,out var link);
        entities.TryGetValue(set,out var entity);
        int kind=entity?.Id??0;
        var definition=entity?.Definition;
        bool historic=HistoricalEntity!=0;
        int generation=historic?HistoricalSchema:link!=null?0:await s.Number("""
            SELECT generation FROM "entity-schema".entity WHERE id=$1 AND published_revision=$2 AND NOT retired
            """,kind,definition.Revision);
        if(entity!=null && (generation==0 ||
            scope.Schema!=0 && scope.Schema!=definition.Revision)) throw new InvalidOperationException("SchemaConflict: refresh archive.");
        if(entity!=null && scope.Generation!=0 && generation!=scope.Generation)
            throw new ArgumentException("Page expired. Refresh the list.");
        string source,where;
        List<object> args=[];
        string Param(object value) { args.Add(value); return "$"+args.Count; }
        if(link!=null)
        {
            source="""(SELECT id record_id,source_id,target_id,revision FROM "entity-data"."record-link" WHERE NOT deleted AND link_id="""+link.Id+") p";
            where="true";
        }
        else if(historic)
        {
            source=$"""(SELECT DISTINCT ON (record_id) *,schema_revision published,'Current' status FROM "entity-data"."store-version" WHERE entity_id={kind} AND schema_revision={HistoricalSchema} ORDER BY record_id,revision DESC) p""";
            where="true";
        }
        else
        {
            source=""" "entity-data"."store-current" p""";
            where=$"p.entity_id={kind} AND p.generation={generation} AND NOT p.deleted"+Relation(kind,scope,Param);
        }
        var baseScope=where;
        if(scope.Anchor!=null && (scope.Link==0 || scope.Cursor!=null || scope.Back || offset!=0 ||
            request.sortInfo?.SortItems.Any(x=>x.fieldName!="Id" || x.sortOrder==SortOrder.DESC)==true))
            throw new ArgumentException("An anchor requires an ascending branch ID query.");
        var baseArgs=args.ToArray();
        if(!historic && entity!=null)where+=" AND p.status<>'Correction'";
        // Drive ID seeks from the membership index, even when the last child is far
        // from the end of the record table. Keep the correction probe independent.
        var queueSource=source;
        if(scope.Link!=0 && scope.Advanced==null && scope.Search.Length==0 && request.filterInfo?.FilterItems.Any()!=true &&
            (request.sortInfo?.SortItems.FirstOrDefault()?.fieldName??"Id")=="Id")
        {
            var parentKey=scope.Incoming?"target_id":"source_id";
            var childKey=scope.Incoming?"source_id":"target_id";
            source=$"""
                "entity-data"."record-link" membership
                JOIN LATERAL (SELECT r.revision,r.schema_revision,r.document_id,r.attributes
                    FROM "entity-data"."store-current" r WHERE r.entity_id={kind} AND r.generation={generation}
                    AND r.record_id=membership.{childKey} AND NOT r.deleted AND r.status<>'Correction' OFFSET 0) child ON true
                CROSS JOIN LATERAL (SELECT membership.{childKey} record_id,child.*) p
                """;
            where=$"membership.link_id={scope.Link} AND NOT membership.deleted AND membership.{parentKey}=$1";
        }
        if(scope.Match!=null && (scope.Link==0 || string.IsNullOrWhiteSpace(scope.Search) ||
            scope.Match is not ("prefix" or "range" or "equals" or "id") ||
            (scope.Match=="range")!=(scope.Through!=null) || scope.Through?.Length>40))
            throw new ArgumentException("Invalid branch filter.");
        if(scope.Match=="id")
            where+=" AND p.record_id="+Param(ArchiveSession.RecordKey(Guid.Parse(scope.Search)));
        else if(scope.Search.Length>0)
        {
            var term=Param(scope.Search.Trim());
            var target=link!=null?"concat_ws(' ',p.source_id,p.target_id)":historic?"lower(p.attributes::text)":"p.searchable";
            if(scope.Match!=null && string.IsNullOrEmpty(scope.Field))
                throw new ArgumentException("Choose an indexed field.");
            if(string.IsNullOrEmpty(scope.Field))
                where+=$" AND (strpos({target},lower({term}))>0 OR p.record_id::text={term})";
            else
            {
                var column=definition?.Columns.SingleOrDefault(c=>c.Field.fieldName==scope.Field)
                    ??throw new ArgumentException("Unknown search field.");
                var (expr,dbType)=ArchiveIndex.Expression(column,"p.");
                if(scope.Match!=null && ArchiveIndex.Policy(definition,column)!="btree")
                    throw new ArgumentException("Choose a B-tree field.");
                if(scope.Match=="range" && (column.Field.dataType!=DataType.Date ||
                    !DateOnly.TryParseExact(scope.Search,"yyyy-MM-dd",out var start) ||
                    !DateOnly.TryParseExact(scope.Through,"yyyy-MM-dd",out var end) || start>end))
                    throw new ArgumentException("Choose an ordered date range.");
                where+=" AND "+(ArchiveIndex.Policy(definition,column) switch {
                    "btree" when scope.Match=="range"=>$"{expr} BETWEEN {term} AND {Param(scope.Through)}",
                    "btree" when scope.Match=="prefix" && column.Field.dataType==DataType.String=>
                        $"{expr} LIKE replace(replace(replace(lower({term}),'!','!!'),'%','!%'),'_','!_') || '%' ESCAPE '!'",
                    "btree" when scope.Match=="prefix"=>throw new ArgumentException("Prefix requires text."),
                    "trigram" when scope.Search.Trim().Length>=3=>$"{expr} LIKE '%' || replace(replace(replace(lower({term}),'!','!!'),'%','!%'),'_','!_') || '%' ESCAPE '!'",
                    "trigram"=>throw new ArgumentException("Use at least three characters for substring search."),
                    "fulltext"=>$"to_tsvector('simple'::regconfig,{expr}) @@ plainto_tsquery('simple'::regconfig,{term})",
                    "btree" when dbType=="text" && column.Field.dataType==DataType.String=>$"{expr}=lower({term})",
                    "btree"=>$"{expr}={term}::{dbType}",
                    _=>throw new ArgumentException("Choose an indexed search field.")
                });
            }
        }
        (string Sql,string Type) Field(string name,bool sort)
        {
            if(name=="Id")return ("p.record_id",link==null?"uuid":"integer");
            if(link!=null && name is "SourceId" or "TargetId") return (name=="SourceId"?"p.source_id":"p.target_id","uuid");
            var column=definition?.Columns.SingleOrDefault(c=>c.Field.fieldName==name)??throw new ArgumentException("Unknown field.");
            var policy=ArchiveIndex.Policy(definition,column);
            if(sort && policy!="btree")throw new ArgumentException("Choose a field with a B-tree index.");
            return ArchiveIndex.Expression(column,"p.");
        }
        long? revision=null,visibleTotal=null;
        if(scope.Link!=0 && await s.Number("""SELECT (to_regclass('"entity-data".collection_state') IS NOT NULL)::int""")==1)
        {
            var state=(await s.Query("""
                SELECT s.revision,CASE WHEN s.ready THEN coalesce(b.total,0) END FROM "entity-data".collection_state s
                LEFT JOIN "entity-data".branch_count b ON (b.epoch,b.link_id,b.incoming,b.parent)=(s.epoch,$1,$2,$3)
                """,r=>(revision:r.GetInt64(0),total:r.IsDBNull(1)?(long?)null:r.GetInt64(1)),scope.Link,scope.Incoming,scope.Parent)).Single();
            revision=state.revision;
            visibleTotal=state.total;
        }
        (string Field,bool Descending)[] order = null;
        if (scope.Advanced != null)
        {
            if (request.page == null || historic || link != null || scope.Anchor.HasValue ||
                scope.Advanced.Order?.Length > 0 && request.sortInfo?.SortItems.Any(x => x.fieldName != "Id" || x.sortOrder != SortOrder.ASC) == true)
                throw new ArgumentException("Advanced search requires a current record page and one order.");
            var compiled = scope.Advanced.Compile(definition,Param,scope.Link != 0 && (visibleTotal == null || visibleTotal > 10000));
            where += " AND " + compiled.Predicate;
            order = compiled.Order;
        }
        if(scope.Anchor.HasValue)where+=" AND p.record_id>="+Param(ArchiveSession.RecordKey(scope.Anchor.Value));
        var context=Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new {
            revision,scope.Match,scope.Through,scope.Advanced,
            NavigationId,set,generation,historic,scope.Search,scope.Field,scope.Parent,scope.Incoming,scope.Link,
            request.filterInfo,request.sortInfo,size
        })));
        var boundary = scope.Cursor == null ? null : Decode(scope.Cursor, context, scope.Back);
        var cols=link==null?"p.schema_revision,p.document_id,p.attributes::text":"p.source_id,p.target_id";
        var mapping = new PageMapping(source, where, "p.record_id", "p.revision," + cols, Field,
            id => link == null ? ArchiveSession.RecordKey(Guid.Parse(id)) : int.Parse(id), ArchiveSession.RecordKey,
            AllowLast:scope.Link!=0 && request.page!=null, Order:order);
        var provider = ServiceContainer.ServiceProvider is IKeyedServiceProvider registered
            ? registered.GetRequiredKeyedService<IPageProvider>((typeof(ArchiveService),"ReadRows"))
            : new RIAPP.DataService.PostgreSQL.PostgresPageProvider();
        var (rows, more, total) = await provider.Read(connection, request, mapping, args,
            boundary == null ? null : new SeekPoint(boundary.Id, boundary.Value), scope.Back, offset, r =>
            {
                object id=link==null ? r.GetGuid(0) : r.GetInt32(0);
                Expando row=new(){["Id"]=id,["Revision"]=r.GetInt32(1)};
                if(link!=null)
                {
                    row["SourceId"]=r.GetGuid(2);
                    row["TargetId"]=r.GetGuid(3);
                }
                else
                {
                    row["SchemaRevision"]=definition.Revision;
                    row["StoredSchema"]=r.GetInt32(2);
                    row["UpgradeStatus"]=r.GetInt32(2)==definition.Revision?"Current":"Available";
                    row["DocumentId"]=r.GetGuid(3).ToString();
                    var values=JsonNode.Parse(r.GetString(4));
                    foreach(var col in definition.Columns)
                        row[col.Field.fieldName]=ArchiveDefinition.Typed(col.Field,values[col.Id]);
                }
                return (id,row,value:r.IsDBNull(r.FieldCount-1)?null:r.GetString(r.FieldCount-1));
            }, Cancellation);
        string Cursor(bool back)
        {
            if(rows.Count==0 || !(back==scope.Back?more:scope.Cursor!=null||offset>0||scope.Anchor!=null))return null;
            var edge=back?rows[0]:rows[^1];
            return Sign(new(context,edge.id.ToString(),edge.value,back));
        }
        bool records=entity!=null && !historic;
        var related=records?await Summaries(s,kind,rows.Select(x=>(Guid)x.id).ToArray(),scope.Counts):[];
        var unresolved=records && await s.Number($"SELECT 1 FROM {queueSource} WHERE {baseScope} AND p.status='Correction' LIMIT 1",baseArgs)==1;
        var result = new QueryResult<Expando>(rows.Select(x=>x.row),total);
        if (request.page == null)
            result.extraInfo = new {generation,next=Cursor(false),previous=Cursor(true),related,unresolved};
        else
        {
            result.page = new PageBoundaries(Cursor(false), Cursor(true));
            result.extensions = new {generation,related,unresolved,revision,visibleTotal};
        }
        return result;
    }
}
