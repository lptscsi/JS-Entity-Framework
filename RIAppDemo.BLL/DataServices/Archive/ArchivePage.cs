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
        string Cursor=null, bool Back=false, int Generation=0, int? Offset=null, int Schema=0,string Field=null);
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
            var bytes=Convert.FromBase64String(cursor);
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
    private async Task<List<object>> Summaries(ArchiveSession s,int entity,Guid[] ids)
    {
        if(ids.Length==0)return [];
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
        var scope=string.IsNullOrEmpty(json)?new Scope():JsonSerializer.Deserialize<Scope>(json,JsonSerializerOptions.Web);
        int size=request.pageSize;
        if (scope == null) throw new ArgumentException("Missing page scope.");
        long offset=scope.Offset??(long)request.pageIndex*size;
        if(scope.Search==null || scope.Back && scope.Cursor==null || size is <1 or >100 || request.pageCount!=1 || request.pageIndex<0 || offset is <0 or >10000 ||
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
        if(entity!=null && (generation==0 || scope.Generation!=0 && generation!=scope.Generation ||
            scope.Schema!=0 && scope.Schema!=definition.Revision)) throw new InvalidOperationException("SchemaConflict: refresh archive.");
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
        var baseArgs=args.ToArray();
        if(!historic && entity!=null)where+=" AND p.status<>'Correction'";
        if(scope.Search.Length>0)
        {
            var term=Param(scope.Search.Trim());
            var target=link!=null?"concat_ws(' ',p.source_id,p.target_id)":historic?"lower(p.attributes::text)":"p.searchable";
            if(string.IsNullOrEmpty(scope.Field))
                where+=$" AND (strpos({target},lower({term}))>0 OR p.record_id::text={term})";
            else
            {
                var column=definition?.Columns.SingleOrDefault(c=>c.Field.fieldName==scope.Field)
                    ??throw new ArgumentException("Unknown search field.");
                var (expr,dbType)=ArchiveIndex.Expression(column,"p.");
                where+=" AND "+(ArchiveIndex.Policy(definition,column) switch {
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
        foreach(var filter in request.filterInfo?.FilterItems??[])
        {
            var (field,type)=Field(filter.fieldName,false);
            var values=filter.values;
            if(values.Count is 0 or >100)throw new ArgumentException("Invalid filter.");
            string Value(string value)=>type=="uuid"?Param(Guid.Parse(value)):type=="text"?$"lower({Param(value)}::text)":$"{Param(value)}::{type}";
            if (type=="uuid")
                foreach (var value in values.Where(v=>v!=null)) ArchiveSession.RecordKey(Guid.Parse(value));
            var first=values[0];
            string test;
            if(filter.kind==FilterType.Equals)
                test=string.Join(" OR ",values.Select(v=>v==null?$"{field} IS NULL":$"{field}={Value(v)}"));
            else if(first==null && filter.kind==FilterType.NotEq)test=$"{field} IS NOT NULL";
            else if(first==null)throw new ArgumentException("Invalid null comparison.");
            else if(filter.kind==FilterType.Between && values.Count==2)test=$"{field} BETWEEN {Value(first)} AND {Value(values[1])}";
            else if(filter.kind is FilterType.Contains or FilterType.StartsWith or FilterType.EndsWith)
            {
                string escaped=first.Replace("!","!!").Replace("%","!%").Replace("_","!_");
                var pattern=(filter.kind==FilterType.StartsWith?"":"%")+escaped+(filter.kind==FilterType.EndsWith?"":"%");
                test=$"{field}::text LIKE lower({Param(pattern)}) ESCAPE '!'";
            }
            else
            {
                var op=filter.kind switch { FilterType.NotEq=>"<>",FilterType.Gt=>">",FilterType.Lt=>"<",FilterType.GtEq=>">=",FilterType.LtEq=>"<=",_=>throw new ArgumentException("Unsupported filter.") };
                test=$"{field}{op}{Value(first)}";
            }
            where+=" AND ("+test+")";
        }
        var sorts=request.sortInfo?.SortItems??[];
        if(sorts.Count>1)throw new ArgumentException("Choose one indexed sort field.");
        var sort=sorts.FirstOrDefault();
        var (key,keyType)=Field(sort?.fieldName??"Id",true);
        bool descending=sort?.sortOrder==SortOrder.DESC;
        var context=Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new {
            NavigationId,set,generation,historic,scope.Search,scope.Field,scope.Parent,scope.Incoming,scope.Link,
            request.filterInfo,request.sortInfo,size
        })));
        int? total=request.isIncludeTotalCount?await s.Number($"SELECT count(*) FROM {source} WHERE {where}",args.ToArray()):null;
        bool reverse=descending^scope.Back;
        string order=reverse?"DESC NULLS FIRST":"ASC NULLS LAST";
        if(scope.Cursor!=null)
        {
            var boundary=Decode(scope.Cursor,context,scope.Back);
            var cmp=reverse?"<":">";
            object boundaryId = link == null ? ArchiveSession.RecordKey(Guid.Parse(boundary.Id)) : int.Parse(boundary.Id);
            var idParameter=Param(boundaryId);
            var tie=$"p.record_id{cmp}{idParameter}";
            if(key=="p.record_id") where+=" AND "+tie;
            else if(boundary.Value==null)
                where+=$" AND (({key} IS NULL AND {tie})"+(reverse?$" OR {key} IS NOT NULL":"")+")";
            else
            {
                string pivot=Param(boundary.Value)+"::"+keyType;
                where+=$" AND (({key},p.record_id){cmp}({pivot},{idParameter})"+(reverse?"":$" OR {key} IS NULL")+")";
            }
        }
        var cols=link==null?"p.schema_revision,p.document_id,p.attributes::text":"p.source_id,p.target_id";
        var rows=await s.Query($"""
            SELECT p.record_id,p.revision,({key})::text,{cols} FROM {source} WHERE {where}
            ORDER BY {key} {order},p.record_id {order} LIMIT {size+1} OFFSET {offset}
            """,r=>{
                object id=link==null ? r.GetGuid(0) : r.GetInt32(0);
                Expando row=new(){["Id"]=id,["Revision"]=r.GetInt32(1)};
                if(link!=null)
                {
                    row["SourceId"]=r.GetGuid(3);
                    row["TargetId"]=r.GetGuid(4);
                }
                else
                {
                    row["SchemaRevision"]=definition.Revision;
                    row["StoredSchema"]=r.GetInt32(3);
                    row["UpgradeStatus"]=r.GetInt32(3)==definition.Revision?"Current":"Available";
                    row["DocumentId"]=r.GetGuid(4).ToString();
                    var values=JsonNode.Parse(r.GetString(5));
                    foreach(var col in definition.Columns)
                        row[col.Field.fieldName]=ArchiveDefinition.Typed(col.Field,values[col.Id]);
                }
                return (id,row,value:r.IsDBNull(2)?null:r.GetString(2));
            },args.ToArray());
        var more=rows.Count>size;
        if(more)rows.RemoveAt(size);
        if(scope.Back)rows.Reverse();
        string Cursor(bool back)
        {
            if(rows.Count==0 || !(back==scope.Back?more:scope.Cursor!=null||offset>0))return null;
            var edge=back?rows[0]:rows[^1];
            return Sign(new(context,edge.id.ToString(),edge.value,back));
        }
        bool records=entity!=null && !historic;
        var related=records?await Summaries(s,kind,rows.Select(x=>(Guid)x.id).ToArray()):[];
        var unresolved=records && await s.Number($"SELECT 1 FROM {source} WHERE {baseScope} AND p.status='Correction' LIMIT 1",baseArgs)==1;
        return new QueryResult<Expando>(rows.Select(x=>x.row),total){
            extraInfo=new {generation,next=Cursor(false),previous=Cursor(true),related,unresolved}
        };
    }
}
