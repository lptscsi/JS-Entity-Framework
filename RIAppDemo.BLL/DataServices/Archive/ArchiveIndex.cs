using RIAPP.DataService.Core.Types;
using System;
using System.Linq;

namespace RIAppDemo.BLL.DataServices.Archive;

internal static class ArchiveIndex
{
    internal static string Policy(ArchiveDefinition definition,ArchiveDefinition.Column column)
    {
        string policy=definition.Metadata[Array.IndexOf(definition.Columns,column)+1]["index"]?.ToString()??"";
        if(policy is "" or "btree" || (column.Field.dataType==DataType.String && policy is "trigram" or "fulltext"))return policy;
        throw new ArgumentException("Invalid field index.");
    }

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
