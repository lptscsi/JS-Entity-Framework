using Microsoft.Extensions.Logging;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Types;
using RIAppDemo.BLL.Models;
using RIAppDemo.BLL.Utils;
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace RIAppDemo.BLL.DataServices
{
    /// <summary>Maps the supported dynamic field type names to <see cref="DataType"/> values and CLR defaults.</summary>
    public static class DynamicFieldTypes
    {
        public static readonly string[] Supported = ["String", "Integer", "Decimal", "Bool", "Date", "DateTime"];

        public static bool TryParse(string name, out DataType dataType)
        {
            dataType = DataType.None;
            if (string.IsNullOrWhiteSpace(name))
            {
                return false;
            }
            foreach (string supported in Supported)
            {
                if (string.Equals(supported, name.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    dataType = Enum.Parse<DataType>(supported);
                    return true;
                }
            }
            return false;
        }

        public static Type ClrType(DataType dataType)
        {
            return dataType switch
            {
                DataType.String => typeof(string),
                DataType.Integer => typeof(int),
                DataType.Decimal => typeof(decimal),
                DataType.Bool => typeof(bool),
                DataType.Date => typeof(DateTime),
                DataType.DateTime => typeof(DateTime),
                _ => typeof(object)
            };
        }

        /// <summary>Returns the value used to backfill existing rows when a non-nullable field is added.</summary>
        public static object DefaultValue(DataType dataType, bool isNullable)
        {
            if (isNullable)
            {
                return null;
            }
            return dataType switch
            {
                DataType.String => "",
                DataType.Integer => 0,
                DataType.Decimal => 0m,
                DataType.Bool => false,
                DataType.Date => DateTime.Today,
                DataType.DateTime => DateTime.Now,
                _ => null
            };
        }
    }

    /// <summary>Result of committing a batch of staged changes to the dynamic store.</summary>
    public sealed class DynamicCommitResult
    {
        public List<DynamicInsertResult> Inserts { get; } = [];
        public List<DynamicUpdateResult> Updates { get; } = [];
    }

    /// <summary>Links a submitted insert row with the server-generated key and timestamp.</summary>
    public sealed record DynamicInsertResult(Expando Row, int Id, DateTime ModifiedDate);

    /// <summary>Links a submitted update row with the server-maintained timestamp.</summary>
    public sealed record DynamicUpdateResult(Expando Row, DateTime ModifiedDate);

    /// <summary>
    /// Holds the runtime-defined schema and rows of the dynamic metadata demo.
    /// State is persisted as JSON in the application data directory (or kept in memory when no path is supplied).
    /// </summary>
    public class DynamicStore
    {
        public const string IdField = "Id";
        public const string ModifiedDateField = "ModifiedDate";
        private static readonly string[] FixedFieldNames = [IdField, ModifiedDateField];

        private readonly object _sync = new();
        private readonly string _filePath;
        private readonly ILogger<DynamicStore> _logger;
        private bool _loaded;
        private List<DynamicFieldInfo> _schema = [];
        private List<Expando> _rows = [];
        private int _nextId = 1;

        private static readonly JsonSerializerOptions JsonOptions = new() { WriteIndented = true };

        private sealed class StoreData
        {
            public List<DynamicFieldInfo> Schema { get; set; } = [];
            public List<Dictionary<string, object>> Rows { get; set; } = [];
            public int NextId { get; set; } = 1;
        }

        public DynamicStore(IPathService pathService, ILogger<DynamicStore> logger)
        {
            _logger = logger;
            string directory = pathService?.DataDirectory;
            _filePath = string.IsNullOrWhiteSpace(directory)
                ? null
                : Path.Combine(directory, "dynamic-demo.json");
        }

        /// <summary>Returns a copy of the user-defined schema fields.</summary>
        public IReadOnlyList<DynamicFieldInfo> GetSchema()
        {
            lock (_sync)
            {
                EnsureLoadedLocked();
                return CloneSchema(_schema);
            }
        }

        /// <summary>Returns copies of all stored rows.</summary>
        public List<Expando> GetRows()
        {
            lock (_sync)
            {
                EnsureLoadedLocked();
                return CloneRows(_rows);
            }
        }

        /// <summary>Returns a copy of the row with the given Id, or null when it does not exist.</summary>
        public Expando GetById(int id)
        {
            lock (_sync)
            {
                EnsureLoadedLocked();
                Expando row = _rows.FirstOrDefault(r => GetId(r) == id);
                return row == null ? null : CloneRow(row);
            }
        }

        /// <summary>Adds a validated field definition, backfills existing rows and persists the schema.</summary>
        public DynamicFieldInfo[] AddField(DynamicFieldInfo field)
        {
            if (field == null)
            {
                throw new DomainServiceException("A field definition is required.");
            }

            string name = (field.Name ?? "").Trim();
            if (!Regex.IsMatch(name, "^[A-Za-z][A-Za-z0-9_]*$"))
            {
                throw new DomainServiceException(
                    $"Invalid field name '{field.Name}'. Use letters, digits and underscore, starting with a letter.");
            }
            if (FixedFieldNames.Any(f => string.Equals(f, name, StringComparison.OrdinalIgnoreCase)))
            {
                throw new DomainServiceException($"The field name '{name}' is reserved for a system field.");
            }
            if (!DynamicFieldTypes.TryParse(field.DataType, out DataType dataType))
            {
                throw new DomainServiceException(
                    $"Unsupported data type '{field.DataType}'. Supported types: {string.Join(", ", DynamicFieldTypes.Supported)}.");
            }

            string range = NormalizeRange(field.Range, dataType);
            string regex = NormalizeRegex(field.Regex, dataType);
            int maxLength = dataType == DataType.String && field.MaxLength > 0 ? field.MaxLength : -1;

            DynamicFieldInfo definition = new()
            {
                Name = name,
                DataType = Enum.GetName(dataType),
                IsNullable = field.IsNullable,
                MaxLength = maxLength,
                Range = range,
                Regex = regex
            };

            lock (_sync)
            {
                EnsureLoadedLocked();
                if (_schema.Any(f => string.Equals(f.Name, name, StringComparison.OrdinalIgnoreCase)))
                {
                    throw new DomainServiceException($"A field named '{name}' already exists.");
                }

                List<DynamicFieldInfo> newSchema = [.. _schema, definition];
                List<Expando> newRows = CloneRows(_rows);
                object defaultValue = DynamicFieldTypes.DefaultValue(dataType, definition.IsNullable);
                foreach (Expando row in newRows)
                {
                    row[name] = defaultValue;
                }

                SaveLocked(newSchema, newRows, _nextId);
                _schema = newSchema;
                _rows = newRows;
                return SnapshotSchemaLocked();
            }
        }

        /// <summary>Removes a user-defined field and strips its values from stored rows.</summary>
        public DynamicFieldInfo[] RemoveField(string fieldName)
        {
            string name = (fieldName ?? "").Trim();
            if (string.IsNullOrEmpty(name))
            {
                throw new DomainServiceException("A field name is required.");
            }
            if (FixedFieldNames.Any(f => string.Equals(f, name, StringComparison.OrdinalIgnoreCase)))
            {
                throw new DomainServiceException($"The field '{name}' is a fixed system field and cannot be removed.");
            }

            lock (_sync)
            {
                EnsureLoadedLocked();
                DynamicFieldInfo existing = _schema.FirstOrDefault(
                    f => string.Equals(f.Name, name, StringComparison.OrdinalIgnoreCase));
                if (existing == null)
                {
                    throw new DomainServiceException($"The field '{name}' does not exist.");
                }

                List<DynamicFieldInfo> newSchema = _schema
                    .Where(f => !string.Equals(f.Name, existing.Name, StringComparison.Ordinal))
                    .ToList();
                List<Expando> newRows = CloneRows(_rows);
                foreach (Expando row in newRows)
                {
                    row.Remove(existing.Name);
                }

                SaveLocked(newSchema, newRows, _nextId);
                _schema = newSchema;
                _rows = newRows;
                return SnapshotSchemaLocked();
            }
        }

        /// <summary>Restores the seeded schema and sample rows.</summary>
        public DynamicFieldInfo[] ResetSchema()
        {
            lock (_sync)
            {
                (List<DynamicFieldInfo> schema, List<Expando> rows, int nextId) = CreateSeed();
                SaveLocked(schema, rows, nextId);
                _schema = schema;
                _rows = rows;
                _nextId = nextId;
                _loaded = true;
                return SnapshotSchemaLocked();
            }
        }

        /// <summary>
        /// Atomically applies staged inserts, updates and deletes and persists the resulting rows.
        /// Existing in-memory state is left untouched when persistence fails.
        /// </summary>
        public DynamicCommitResult CommitChanges(
            IReadOnlyList<Expando> inserts,
            IReadOnlyList<Expando> updates,
            IReadOnlyList<Expando> deletes)
        {
            lock (_sync)
            {
                EnsureLoadedLocked();
                List<Expando> newRows = CloneRows(_rows);
                int nextId = _nextId;
                DynamicCommitResult result = new();

                foreach (Expando insert in inserts ?? [])
                {
                    int id = nextId++;
                    DateTime modifiedDate = DateTime.Now;
                    Expando stored = new()
                    {
                        [IdField] = id,
                        [ModifiedDateField] = modifiedDate
                    };
                    foreach (DynamicFieldInfo def in _schema)
                    {
                        stored[def.Name] = GetSubmittedValue(insert, def);
                    }
                    newRows.Add(stored);
                    result.Inserts.Add(new DynamicInsertResult(insert, id, modifiedDate));
                }

                foreach (Expando update in updates ?? [])
                {
                    int id = GetId(update);
                    Expando stored = newRows.FirstOrDefault(r => GetId(r) == id)
                        ?? throw new DomainServiceException($"The record with Id {id} no longer exists.");
                    DateTime modifiedDate = DateTime.Now;
                    foreach (DynamicFieldInfo def in _schema)
                    {
                        stored[def.Name] = GetSubmittedValue(update, def);
                    }
                    stored[ModifiedDateField] = modifiedDate;
                    result.Updates.Add(new DynamicUpdateResult(update, modifiedDate));
                }

                foreach (Expando delete in deletes ?? [])
                {
                    int id = GetId(delete);
                    int index = newRows.FindIndex(r => GetId(r) == id);
                    if (index < 0)
                    {
                        throw new DomainServiceException($"The record with Id {id} no longer exists.");
                    }
                    newRows.RemoveAt(index);
                }

                SaveLocked(_schema, newRows, nextId);
                _rows = newRows;
                _nextId = nextId;
                return result;
            }
        }

        private void EnsureLoadedLocked()
        {
            if (_loaded)
            {
                return;
            }
            _loaded = true;

            if (_filePath != null && File.Exists(_filePath))
            {
                try
                {
                    StoreData data = JsonSerializer.Deserialize<StoreData>(
                        File.ReadAllText(_filePath), JsonOptions);
                    if (data != null && data.Schema != null && data.Schema.Count > 0)
                    {
                        _schema = CloneSchema(data.Schema);
                        _rows = ConvertLoadedRows(data.Rows, _schema);
                        _nextId = Math.Max(
                            data.NextId,
                            _rows.Select(GetId).DefaultIfEmpty(0).Max() + 1);
                        return;
                    }
                }
                catch (Exception ex)
                {
                    _logger?.LogWarning(ex, "Could not load the dynamic demo store from {FilePath}; reseeding.", _filePath);
                }
            }

            (_schema, _rows, _nextId) = CreateSeed();
            try
            {
                SaveLocked(_schema, _rows, _nextId);
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Could not persist the seeded dynamic demo store to {FilePath}.", _filePath);
            }
        }

        private void SaveLocked(List<DynamicFieldInfo> schema, List<Expando> rows, int nextId)
        {
            if (_filePath == null)
            {
                return;
            }
            string directory = Path.GetDirectoryName(_filePath);
            if (!string.IsNullOrEmpty(directory))
            {
                Directory.CreateDirectory(directory);
            }
            StoreData data = new()
            {
                Schema = schema,
                Rows = rows.Select(r => new Dictionary<string, object>(r)).ToList(),
                NextId = nextId
            };
            File.WriteAllText(_filePath, JsonSerializer.Serialize(data, JsonOptions));
        }

        private DynamicFieldInfo[] SnapshotSchemaLocked()
        {
            return [.. _schema.Select(CloneField)];
        }

        private static List<DynamicFieldInfo> CloneSchema(IEnumerable<DynamicFieldInfo> schema)
        {
            return [.. schema.Select(CloneField)];
        }

        private static DynamicFieldInfo CloneField(DynamicFieldInfo f)
        {
            return new DynamicFieldInfo
            {
                Name = f.Name,
                DataType = f.DataType,
                IsNullable = f.IsNullable,
                MaxLength = f.MaxLength,
                Range = f.Range ?? "",
                Regex = f.Regex ?? ""
            };
        }

        private static List<Expando> CloneRows(IEnumerable<Expando> rows)
        {
            return [.. rows.Select(CloneRow)];
        }

        private static Expando CloneRow(Expando row)
        {
            Expando copy = new();
            foreach (KeyValuePair<string, object> pair in row)
            {
                copy[pair.Key] = pair.Value;
            }
            return copy;
        }

        private static int GetId(Expando row)
        {
            if (row == null || !row.TryGetValue(IdField, out object value) || value == null)
            {
                throw new DomainServiceException("The record has no Id value.");
            }
            return Convert.ToInt32(value, CultureInfo.InvariantCulture);
        }

        private static object GetSubmittedValue(Expando row, DynamicFieldInfo def)
        {
            if (row != null && row.TryGetValue(def.Name, out object value))
            {
                return value;
            }
            if (!DynamicFieldTypes.TryParse(def.DataType, out DataType dataType))
            {
                return null;
            }
            return DynamicFieldTypes.DefaultValue(dataType, def.IsNullable);
        }

        private static List<Expando> ConvertLoadedRows(
            IEnumerable<Dictionary<string, object>> rows,
            List<DynamicFieldInfo> schema)
        {
            List<Expando> result = [];
            if (rows == null)
            {
                return result;
            }
            Dictionary<string, DynamicFieldInfo> byName = schema.ToDictionary(
                f => f.Name, StringComparer.OrdinalIgnoreCase);

            foreach (Dictionary<string, object> raw in rows)
            {
                Expando row = new();
                foreach (KeyValuePair<string, object> pair in raw)
                {
                    if (string.Equals(pair.Key, IdField, StringComparison.OrdinalIgnoreCase))
                    {
                        object id = ConvertValue(pair.Value, DataType.Integer);
                        row[IdField] = id == null ? 0 : Convert.ToInt32(id, CultureInfo.InvariantCulture);
                    }
                    else if (string.Equals(pair.Key, ModifiedDateField, StringComparison.OrdinalIgnoreCase))
                    {
                        object date = ConvertValue(pair.Value, DataType.DateTime);
                        row[ModifiedDateField] = date == null ? DateTime.Now : (DateTime)date;
                    }
                    else if (byName.TryGetValue(pair.Key, out DynamicFieldInfo def)
                        && DynamicFieldTypes.TryParse(def.DataType, out DataType dataType))
                    {
                        row[def.Name] = ConvertValue(pair.Value, dataType);
                    }
                }
                result.Add(row);
            }
            return result;
        }

        private static object ConvertValue(object value, DataType dataType)
        {
            if (value is JsonElement element)
            {
                if (element.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
                {
                    return null;
                }
                return dataType switch
                {
                    DataType.String => element.ValueKind == JsonValueKind.String ? element.GetString() : element.ToString(),
                    DataType.Integer => element.GetInt32(),
                    DataType.Decimal => element.GetDecimal(),
                    DataType.Bool => element.GetBoolean(),
                    DataType.Date or DataType.DateTime => element.GetDateTime(),
                    _ => element.ToString()
                };
            }
            return value;
        }

        private static string NormalizeRange(string range, DataType dataType)
        {
            string trimmed = (range ?? "").Trim();
            if (string.IsNullOrEmpty(trimmed))
            {
                return "";
            }
            if (dataType is DataType.String or DataType.Bool)
            {
                throw new DomainServiceException("Range is only supported for numeric and date fields.");
            }
            string[] parts = trimmed.Split(',');
            if (parts.Length != 2)
            {
                throw new DomainServiceException("Range must have the form 'min,max' (either bound may be empty).");
            }
            for (int i = 0; i < parts.Length; i++)
            {
                string part = parts[i].Trim();
                parts[i] = part;
                if (part.Length == 0)
                {
                    continue;
                }
                if (dataType is DataType.Date or DataType.DateTime)
                {
                    if (!DateTime.TryParseExact(part, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
                    {
                        throw new DomainServiceException("Date range bounds must use the yyyy-MM-dd format.");
                    }
                }
                else if (!double.TryParse(part, NumberStyles.Float, CultureInfo.InvariantCulture, out _))
                {
                    throw new DomainServiceException("Numeric range bounds must be valid numbers.");
                }
            }
            return $"{parts[0]},{parts[1]}";
        }

        private static string NormalizeRegex(string regex, DataType dataType)
        {
            string trimmed = (regex ?? "").Trim();
            if (string.IsNullOrEmpty(trimmed))
            {
                return "";
            }
            if (dataType != DataType.String)
            {
                throw new DomainServiceException("Regex is only supported for String fields.");
            }
            try
            {
                _ = new Regex(trimmed);
            }
            catch (ArgumentException ex)
            {
                throw new DomainServiceException($"Invalid regular expression: {ex.Message}", ex);
            }
            return trimmed;
        }

        private static (List<DynamicFieldInfo> schema, List<Expando> rows, int nextId) CreateSeed()
        {
            List<DynamicFieldInfo> schema =
            [
                new() { Name = "Name", DataType = "String", IsNullable = false, MaxLength = 100 },
                new() { Name = "Quantity", DataType = "Integer", IsNullable = false },
                new() { Name = "Price", DataType = "Decimal", IsNullable = false },
                new() { Name = "Active", DataType = "Bool", IsNullable = false },
                new() { Name = "LaunchDate", DataType = "Date", IsNullable = true }
            ];

            (string name, int qty, decimal price, bool active, DateTime? launch)[] seedRows =
            [
                ("Alpha Widget", 12, 19.99m, true, new DateTime(2024, 1, 15)),
                ("Beta Gadget", 4, 149.50m, true, new DateTime(2024, 3, 2)),
                ("Gamma Sensor", 27, 8.75m, false, null),
                ("Delta Module", 0, 0m, false, null),
                ("Epsilon Controller", 9, 59.00m, true, new DateTime(2024, 11, 20)),
                ("Zeta Adapter", 15, 24.95m, true, new DateTime(2025, 2, 10)),
                ("Eta Relay", 3, 12.00m, false, new DateTime(2023, 7, 4)),
                ("Theta Switch", 40, 5.25m, true, new DateTime(2025, 5, 30))
            ];

            List<Expando> rows = [];
            int id = 1;
            DateTime modified = new(2026, 1, 1, 9, 0, 0);
            foreach ((string name, int qty, decimal price, bool active, DateTime? launch) in seedRows)
            {
                rows.Add(new Expando
                {
                    [IdField] = id++,
                    [ModifiedDateField] = modified,
                    ["Name"] = name,
                    ["Quantity"] = qty,
                    ["Price"] = price,
                    ["Active"] = active,
                    ["LaunchDate"] = launch
                });
            }
            return (schema, rows, id);
        }
    }
}
