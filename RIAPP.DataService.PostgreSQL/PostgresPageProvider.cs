using System.Data.Common;
using Npgsql;
using RIAPP.DataService.Core.Types;

namespace RIAPP.DataService.PostgreSQL;

/// <summary>Executes a bounded page in the caller's transaction using a trusted field map.</summary>
public sealed class PostgresPageProvider : IPageProvider
{
    public async Task<RowPage<T>> Read<T>(DbConnection connection, QueryRequest request, PageMapping mapping,
        IReadOnlyList<object> parameters, SeekPoint boundary, bool backward, long offset,
        Func<DbDataReader, T> read, CancellationToken cancellation)
    {
        cancellation.ThrowIfCancellationRequested();
        int size = request.pageSize;
        if (size is < 1 or > 100 || request.pageCount != 1 || offset is < 0 or > 10000 ||
            (boundary != null && offset != 0) || (backward && boundary == null && (!mapping.AllowLast || offset!=0)))
            throw new ArgumentException("Invalid page.");
        var args = parameters.ToList();
        string Param(object value) { args.Add(value); return "$" + args.Count; }
        NpgsqlCommand Command(string sql)
        {
            var cmd = new NpgsqlCommand(sql, (NpgsqlConnection)connection);
            foreach (var value in args) cmd.Parameters.Add(new NpgsqlParameter { Value = value ?? DBNull.Value });
            return cmd;
        }
        var where = mapping.Predicate;
        foreach(var filter in request.filterInfo?.FilterItems??[])
        {
            var (field,type)=mapping.Field(filter.fieldName,false);
            var values=filter.values;
            if (values == null || values.Count is 0 or >100 ||
                filter.kind != FilterType.Equals && values.Count != (filter.kind == FilterType.Between ? 2 : 1) ||
                filter.kind == FilterType.Between && values[1] == null)
                throw new ArgumentException("Invalid filter.");
            string Value(string value)=>type=="uuid"?Param(Guid.Parse(value)):type=="text"?$"lower({Param(value)}::text)":$"{Param(value)}::{type}";
            if (type=="uuid")
                foreach (var value in values.Where(v=>v!=null)) mapping.ValidateGuid?.Invoke(Guid.Parse(value));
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
        var (key,keyType)=mapping.Field(sort?.fieldName??"Id",true);
        bool descending=sort?.sortOrder==SortOrder.DESC;
        int? total = null;
        if (request.isIncludeTotalCount)
        {
            await using var count = Command($"SELECT count(*) FROM {mapping.Source} WHERE {where}");
            total = Convert.ToInt32(await count.ExecuteScalarAsync(cancellation));
        }
        bool reverse = descending ^ backward;
        string order = reverse ? "DESC NULLS FIRST" : "ASC NULLS LAST";
        if (boundary != null)
        {
            var cmp=reverse?"<":">";
            object boundaryId = mapping.ParseId(boundary.Id);
            var idParameter=Param(boundaryId);
            var tie=$"{mapping.Key}{cmp}{idParameter}";
            if(key==mapping.Key) where+=" AND "+tie;
            else if(boundary.Value==null)
                where+=$" AND (({key} IS NULL AND {tie})"+(reverse?$" OR {key} IS NOT NULL":"")+")";
            else
            {
                string pivot=Param(boundary.Value)+"::"+keyType;
                where+=$" AND (({key},{mapping.Key}){cmp}({pivot},{idParameter})"+(reverse?"":$" OR {key} IS NULL")+")";
            }
        }
        await using var command = Command($"""
            SELECT {mapping.Key}, {mapping.Columns}, ({key})::text FROM {mapping.Source} WHERE {where}
            ORDER BY {key} {order}, {mapping.Key} {order} LIMIT {size+1} OFFSET {offset}
            """);
        await using var reader = await command.ExecuteReaderAsync(cancellation);
        List<T> rows = [];
        while (await reader.ReadAsync(cancellation)) rows.Add(read(reader));
        var more = rows.Count > size;
        if (more) rows.RemoveAt(size);
        if (backward) rows.Reverse();
        return new(rows, more, total);
    }
}
