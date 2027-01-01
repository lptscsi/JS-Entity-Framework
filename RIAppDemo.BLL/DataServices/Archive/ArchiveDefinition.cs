using RIAPP.DataService.Core.Types;
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace RIAppDemo.BLL.DataServices.Archive;

/// <summary>Identifies a field that needs correction and preserves its original JSON value for review.</summary>
public record ConversionIssue(string FieldId, string Name, JsonNode Original, string Reason);
/// <summary>Contains converted values by stable field ID and any issues blocking a typed read.</summary>
public record Projection(JsonObject Values, List<ConversionIssue> Issues);

/// <summary>Interprets one ordered form revision and translates between JRIAPP names and stored field IDs.</summary>
public sealed class ArchiveDefinition
{
    /// <summary>Associates a stable field ID with its validation metadata, conversion rule and display role.</summary>
    public record Column(string Id, Field Field, string Rule, JsonNode Default, bool Display);
    /// <summary>Identifies this form within the entity's ordered sequence of publications.</summary>
    public int Revision { get; }
    /// <summary>Gets the entity name as recorded for this revision.</summary>
    public string Name { get; }
    /// <summary>Holds the ordered descriptors persisted with the definition, including the generated key.</summary>
    public JsonArray Metadata { get; }
    /// <summary>Lists business fields in display order, excluding the generated record key.</summary>
    public Column[] Columns { get; }
    /// <summary>Selects the field used to label this entity in relationships and record pickers.</summary>
    public Column Display => Columns.First(c => c.Display);
    /// <summary>Creates a fresh JRIAPP field list so request-specific additions leave the stored definition intact.</summary>
    public FieldsList Fields => Metadata.Deserialize<FieldsList>();
    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;

    /// <summary>Validates descriptors, assigns missing IDs when drafting and resolves dependencies by stable ID.</summary>
    public ArchiveDefinition(int revision, string name, string json, bool assignIds = false)
    {
        Revision = revision;
        Name = name;
        Metadata = JsonNode.Parse(json).AsArray();
        var fields = ArchiveSchemaService.ParseFields(json);
        HashSet<Guid> ids = [];
        List<Column> columns = [];
        for (int i = 1; i < fields.Count; i++)
        {
            var node = Metadata[i].AsObject();
            if (node["fieldId"] == null && assignIds) node["fieldId"] = Guid.NewGuid().ToString();
            if (!Guid.TryParseExact(node["fieldId"]?.ToString(), "D", out var id) || !ids.Add(id))
                throw new ArgumentException("A unique field identifier is required.");
            var field = fields[i];
            if (node["rule"]?.ToString() is not (null or "" or "integer" or "manual"))
                throw new ArgumentException("Unknown conversion rule.");
            if (!string.IsNullOrEmpty(field.range))
            {
                var bounds = field.range.Split(',');
                foreach (var bound in bounds.Where(b => b.Length > 0)) _ = Bound(field, bound);
                if (bounds.All(b => b.Length > 0) && Bound(field, bounds[0]) > Bound(field, bounds[1]))
                    throw new ArgumentException("Invalid range.");
            }
            if (node["defaultValue"] is JsonNode value) _ = Typed(field, value);
            node["isNullable"] = field.isNullable;
            columns.Add(new(id.ToString(), field, node["rule"]?.ToString(), node["defaultValue"],
                node["display"]?.GetValue<bool>() ?? false));
        }
        if (columns.All(c => !c.Display))
        {
            Metadata[1]["display"] = true;
            columns[0] = columns[0] with { Display = true };
        }
        if (columns.Count(c => c.Display) != 1) throw new ArgumentException("Choose one display field.");
        Columns = columns.ToArray();
        var idsByName = Columns.ToDictionary(c => c.Field.fieldName, c => c.Id);
        for (int i = 0; i < Columns.Length; ++i)
        {
            var column = Columns[i];
            var descriptor = Metadata[i + 1];
            var dependencies = descriptor["dependencyIds"]?.Deserialize<string[]>() ??
                (column.Field.dependentOn ?? "").Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
                .Select(name => idsByName.GetValueOrDefault(name)).ToArray();
            if (dependencies.Length == 0) continue;
            if (dependencies.Contains(column.Id) || dependencies.Any(id => !idsByName.ContainsValue(id)))
                throw new ArgumentException($"Invalid dependency for {column.Field.fieldName}.");
            descriptor["dependencyIds"] = JsonSerializer.SerializeToNode(dependencies);
            descriptor["dependentOn"] = string.Join(",", dependencies.Select(id => Columns.Single(c => c.Id == id).Field.fieldName));
        }
    }

    /// <summary>Rejects type changes without a supported automatic conversion or an explicit conversion decision.</summary>
    public void CheckTransition(ArchiveDefinition previous)
    {
        foreach (var column in Columns)
        {
            var from = previous?.Columns.SingleOrDefault(c => c.Id == column.Id)?.Field.dataType;
            var to = column.Field.dataType;
            if (from == null || from == to || (from == DataType.Integer && to == DataType.Decimal)) continue;
            if (column.Rule == "manual") continue;
            if (to == DataType.Integer && from is (DataType.String or DataType.Decimal) && column.Rule == "integer") continue;
            throw new ArgumentException($"Choose a conversion for {column.Field.fieldName}.");
        }
    }

    /// <summary>Converts a range endpoint to a comparable numeric value, using ticks for calendar dates.</summary>
    private static decimal Bound(Field field, string input) => field.dataType switch
    {
        DataType.Date or DataType.DateTime => DateTime.ParseExact(input, "yyyy-MM-dd", Culture).Ticks,
        DataType.Integer or DataType.Decimal => decimal.Parse(input, NumberStyles.AllowDecimalPoint | NumberStyles.AllowLeadingSign, Culture),
        _ => throw new ArgumentException("Range requires a numeric or date field.")
    };

    /// <summary>Converts a JSON value to its declared type and enforces nullability, precision and field constraints.</summary>
    public static object Typed(Field field, JsonNode value)
    {
        if (value == null)
        {
            if (!field.isNullable) throw new ArgumentException("A value is required.");
            return null;
        }
        object typed = field.dataType switch
        {
            DataType.Bool => value.Deserialize<bool>(),
            DataType.String => value.Deserialize<string>(),
            DataType.Integer => value.Deserialize<long>(),
            DataType.Decimal => value.Deserialize<decimal>(),
            DataType.Date => value.Deserialize<DateTime>().Date,
            DataType.DateTime => value.Deserialize<DateTime>(),
            _ => throw new ArgumentException("Unsupported type.")
        };
        if (typed is decimal numberValue && !ExactDecimal(value, numberValue))
            throw new ArgumentException("The number exceeds supported decimal precision.");
        if (typed is string text)
        {
            if (!field.isNullable && string.IsNullOrWhiteSpace(text)) throw new ArgumentException("A value is required.");
            if (field.maxLength > 0 && text.Length > field.maxLength) throw new ArgumentException("Text exceeds the length limit.");
            if (!string.IsNullOrEmpty(field.regex) && !Regex.IsMatch(text, field.regex, RegexOptions.NonBacktracking, TimeSpan.FromSeconds(1)))
                throw new ArgumentException("Text does not match the pattern.");
        }
        if (!string.IsNullOrEmpty(field.range))
        {
            var bounds = field.range.Split(',');
            decimal number = typed is DateTime date ? date.Date.Ticks : Convert.ToDecimal(typed, Culture);
            if ((bounds[0].Length > 0 && number < Bound(field, bounds[0])) ||
                (bounds[1].Length > 0 && number > Bound(field, bounds[1])))
                throw new ArgumentException("Value outside the allowed range.");
        }
        return typed;
    }

    // Decimal deserialization can round a JSON literal before the conversion rules run.
    /// <summary>Compares the original JSON digits with the parsed decimal to detect silent rounding.</summary>
    private static bool ExactDecimal(JsonNode value, decimal parsed)
    {
        string literal = value.ToJsonString();
        int exponent = literal.IndexOfAny(['E','e']);
        int scale = exponent < 0 ? 0 : int.Parse(literal[(exponent+1)..], Culture);
        string mantissa = exponent < 0 ? literal : literal[..exponent];
        int point = mantissa.IndexOf('.');
        if (point >= 0) scale -= mantissa.Length - point - 1;
        var digits = System.Numerics.BigInteger.Parse(mantissa.Replace(".", ""), Culture);
        if (digits.IsZero) return parsed == 0;
        if (scale is < -1000 or > 1000) return false;
        int decimals = (decimal.GetBits(parsed)[3] >> 16) & 255;
        var coefficient = System.Numerics.BigInteger.Parse(parsed.ToString(Culture).Replace(".", ""), Culture);
        return digits * System.Numerics.BigInteger.Pow(10, Math.Max(0,scale+decimals)) ==
            coefficient * System.Numerics.BigInteger.Pow(10, Math.Max(0,-scale-decimals));
    }

    /// <summary>
    /// Applies intervening schema transitions in order. Final corrections override failed conversions by
    /// field ID and preserve the distinction between absent and explicitly cleared values.
    /// </summary>
    public static Projection Project(IReadOnlyList<ArchiveDefinition> versions, int stored, JsonObject original,
        JsonObject corrections = null)
    {
        var values = original;
        Dictionary<string, ConversionIssue> issues = [];
        foreach (var schema in versions.Where(v => v.Revision > stored || v == versions[^1]))
        {
            var previous = versions.FirstOrDefault(v => v.Revision == schema.Revision - 1);
            JsonObject next = new();
            foreach (var col in schema.Columns)
            {
                var id = col.Id;
                var field = col.Field;
                bool present = values.TryGetPropertyValue(id, out var value);
                var from = previous?.Columns.FirstOrDefault(c => c.Id == id)?.Field.dataType;
                try
                {
                    if (schema == versions[^1] && corrections != null && corrections.ContainsKey(id))
                    {
                        value = corrections[id];
                        present = true;
                        issues.Remove(id);
                    }
                    else if (issues.ContainsKey(id)) continue;
                    else if (!present)
                    {
                        value = col.Default;
                        present = value != null;
                    }
                    else if (schema.Revision > stored && from != null && from != field.dataType && value != null)
                    {
                        if (from == DataType.Integer && field.dataType == DataType.Decimal)
                            value = JsonValue.Create((decimal)value.Deserialize<long>());
                        else if (col.Rule == "integer" && field.dataType == DataType.Integer)
                        {
                            if (from == DataType.String)
                                value = JsonValue.Create(long.Parse(value.GetValue<string>(), NumberStyles.AllowLeadingSign, Culture));
                            else
                            {
                                decimal amount = value.Deserialize<decimal>();
                                if (!ExactDecimal(value,amount) || decimal.Truncate(amount) != amount)
                                    throw new ArgumentException("Fractional value cannot become an integer.");
                                value = JsonValue.Create(checked((long)amount));
                            }
                        }
                        else throw new ArgumentException("Manual conversion required.");
                    }
                    _ = Typed(field, value);
                    if (present) next[id] = value?.DeepClone();
                }
                catch (Exception ex) when (ex is ArgumentException or FormatException or OverflowException or JsonException or InvalidOperationException)
                {
                    issues[id] = new(id, field.fieldName, original[id]?.DeepClone(), ex.Message);
                }
            }
            values = next;
        }
        return new(values, issues.Values.Where(i => versions[^1].Columns.Any(c => c.Id == i.FieldId)).ToList());
    }
}
