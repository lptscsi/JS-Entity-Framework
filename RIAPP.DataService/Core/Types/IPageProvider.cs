#nullable enable
using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Threading;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.Types;

/// <summary>Source, expressions and projection are trusted service mappings, never wire values.</summary>
public sealed record PageMapping(string Source, string Predicate, string Key, string Columns,
    Func<string,bool,(string Sql,string Type)> Field, Func<string,object> ParseId,
    Func<Guid,Guid>? ValidateGuid = null, bool AllowLast = false,
    IReadOnlyList<(string Field, bool Descending)>? Order = null);

public sealed record SeekPoint(string Id, string? Value);
public sealed record RowPage<T>(List<T> Rows, bool More, int? Total);

public interface IPageProvider
{
    Task<RowPage<T>> Read<T>(DbConnection connection, QueryRequest request, PageMapping mapping,
        IReadOnlyList<object> parameters, SeekPoint? boundary, bool backward, long offset,
        Func<DbDataReader, T> read, CancellationToken cancellation);
}
