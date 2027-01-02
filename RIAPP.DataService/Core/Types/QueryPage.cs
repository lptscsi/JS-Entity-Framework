#nullable enable
using System;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace RIAPP.DataService.Core.Types;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record QueryPage(string? cursor = null, string? direction = null, int? offset = null)
{
    public void Validate(int size, int count, int maxSize, int maxOffset)
    {
        if (size < 1 || size > maxSize || count != 1 || offset < 0 || offset > maxOffset ||
            (cursor == null ? direction != null : string.IsNullOrWhiteSpace(cursor) ||
                offset != null || direction is not ("forward" or "backward")))
            throw new ArgumentException("Invalid page boundary or size.");
    }
}

public sealed record PageBoundaries(string? next, string? previous);

/// <summary>Bind the extension only to the type selected by the registered read handler.</summary>
public static class QueryExtensions
{
    private static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow
    };

    public static T Bind<T>(this QueryRequest request) where T : class
    {
        try
        {
            return request.extensions?.Deserialize<T>(Options) ??
                throw new ArgumentException("Missing query extensions.");
        }
        catch (JsonException)
        {
            throw new ArgumentException("Invalid query extensions.");
        }
    }
}
