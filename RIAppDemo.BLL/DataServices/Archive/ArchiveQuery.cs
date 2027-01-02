using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using RIAPP.DataService.Core.Types;

namespace RIAppDemo.BLL.DataServices.Archive;

internal sealed record ArchiveSort(string FieldId, bool Descending = false);
internal sealed record ArchiveCondition(string Mode = null, ArchiveCondition[] Children = null,
    string FieldId = null, string Op = null, string Value = null, string Through = null);

internal sealed record ArchiveQuery(int Version, ArchiveCondition Root = null, ArchiveSort[] Order = null)
{
    internal (string Predicate, (string Field, bool Descending)[] Order) Compile(
        ArchiveDefinition definition, Func<object,string> param, bool large = false)
    {
        if (definition == null || Version != 1 || Order?.Length > 3 || Root == null && !(Order?.Length > 0))
            throw new ArgumentException("Expected a version 1 archive query.");
        ArchiveDefinition.Column Resolve(string id) =>
            definition.Columns.SingleOrDefault(c => c.Id == id) ??
                throw new ArgumentException("Field unavailable. Review this search.");

        var keys = (Order ?? []).Select(sort =>
        {
            if (sort == null) throw new ArgumentException("Invalid sort.");
            var field = Resolve(sort.FieldId);
            if (ArchiveIndex.Policy(definition,field) != "btree")
                throw new ArgumentException("Sort requires a B-tree index.");
            return (Field:field.Field.fieldName, sort.Descending);
        }).ToArray();
        if (keys.Select(k => k.Field).Distinct().Count() != keys.Length)
            throw new ArgumentException("Duplicate sort field.");

        int count = 0;
        string Visit(ArchiveCondition node, int depth)
        {
            if (node == null) throw new ArgumentException("Missing condition.");
            if (node.Children != null)
            {
                if (depth > 3 || node.Children.Length is 0 or > 20 || node.Mode is not ("all" or "any") ||
                    node.FieldId != null || node.Op != null || node.Value != null || node.Through != null)
                    throw new ArgumentException("Use up to three levels of all or any groups.");
                return "(" + string.Join(node.Mode == "all" ? " AND " : " OR ",
                    node.Children.Select(child => Visit(child,depth+1))) + ")";
            }
            if (++count > 20 || node.Mode != null || (node.Op == "between") != (node.Through != null))
                throw new ArgumentException("Use at most 20 well-formed conditions.");
            var column = Resolve(node.FieldId);
            var (sql, _) = ArchiveIndex.Expression(column,"p.");
            var type = column.Field.dataType;
            if (large && (ArchiveIndex.Policy(definition,column) != "btree" || node.Op == "contains"))
                throw new ArgumentException("Choose an indexed condition on a large collection.");
            if (node.Op is "null" or "notNull")
            {
                if (node.Value != null) throw new ArgumentException("Null checks take no value.");
                return sql + (node.Op == "null" ? " IS NULL" : " IS NOT NULL");
            }

            // Dates in the archive are calendar values. Compare day boundaries inclusively.
            if (type is DataType.Date or DataType.DateTime) sql = $"left({sql},10)";
            string Value(string value)
            {
                if (value == null || value.Length > 512 || value.Contains('\0'))
                    throw new ArgumentException("Expected a value of at most 512 characters.");
                var culture = CultureInfo.InvariantCulture;
                return type switch
                {
                    DataType.String when !(column.Field.maxLength > 0 && value.Length > column.Field.maxLength)
                        => $"lower({param(value)}::text)",
                    DataType.Integer when int.TryParse(value,NumberStyles.Integer,culture,out var i) => param(i),
                    DataType.Decimal when decimal.TryParse(value,NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint,culture,out var d) => param(d),
                    DataType.Bool when bool.TryParse(value,out var flag) => param(flag),
                    DataType.Date or DataType.DateTime when DateOnly.TryParseExact(value,"yyyy-MM-dd",culture,DateTimeStyles.None,out _) => param(value),
                    _ => throw new ArgumentException("Value does not match the published field.")
                };
            }
            var first = Value(node.Value);
            return node.Op switch
            {
                "eq" => $"{sql}={first}",
                "ne" => $"{sql}<>{first}",
                "between" when type != DataType.Bool => $"{sql} BETWEEN {first} AND {Value(node.Through)}",
                "gte" when type != DataType.Bool => $"{sql}>={first}",
                "lte" when type != DataType.Bool => $"{sql}<={first}",
                "contains" when type == DataType.String => $"strpos({sql},{first})>0",
                "prefix" when type == DataType.String => $"starts_with({sql},{first})",
                _ => throw new ArgumentException("Unsupported archive comparison.")
            };
        }
        return (Root == null ? "true" : Visit(Root,1), keys);
    }
}
