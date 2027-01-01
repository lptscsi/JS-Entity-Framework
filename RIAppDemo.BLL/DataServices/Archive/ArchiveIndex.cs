using RIAPP.DataService.Core.Types;
using System;
using System.Linq;

namespace RIAppDemo.BLL.DataServices.Archive;

/// <summary>Shares field index rules between PostgreSQL index creation and archive queries.</summary>
internal static class ArchiveIndex
{
    /// <summary>Validates the requested index strategy against the column type. An empty policy disables indexing.</summary>
    internal static string Policy(ArchiveDefinition definition,ArchiveDefinition.Column column)
    {
        string policy=definition.Metadata[Array.IndexOf(definition.Columns,column)+1]["index"]?.ToString()??"";
        if(policy is "" or "btree" || (column.Field.dataType==DataType.String && policy is "trigram" or "fulltext"))return policy;
        throw new ArgumentException("Invalid field index.");
    }

    /// <summary>
    /// Builds the SQL expression and comparison type for a trusted field UUID so filters and indexes use
    /// identical casts.
    /// </summary>
    internal static (string Sql,string Type) Expression(ArchiveDefinition.Column column,string prefix)
    {
        string scalar=$"({prefix}attributes->>'{Guid.Parse(column.Id):D}')";
        return column.Field.dataType switch {
            DataType.Integer or DataType.Decimal=>($"({scalar})::numeric","numeric"),
            DataType.Bool=>($"({scalar})::boolean","boolean"),
            DataType.Date or DataType.DateTime=> (scalar,"text"),
            _=>($"lower({scalar})","text")
        };
    }
}
