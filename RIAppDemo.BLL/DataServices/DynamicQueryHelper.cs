using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

namespace RIAppDemo.BLL.DataServices
{
    /// <summary>
    /// Applies filter, sort and paging criteria to in-memory <see cref="Expando"/> rows using the set's metadata.
    /// The framework Dynamic LINQ pipeline resolves field names through the dictionary indexer but cannot compare
    /// boxed <see cref="object"/> values or call string methods on them, so dynamic sets use this metadata-aware helper.
    /// </summary>
    public static class DynamicQueryHelper
    {
        private sealed class ValueComparer : IComparer<object>
        {
            public static readonly ValueComparer Instance = new();

            public int Compare(object x, object y)
            {
                return CompareValues(x, y);
            }
        }

        public static QueryResult<Expando> Query(
            IEnumerable<Expando> source,
            QueryRequest queryInfo,
            DbSetInfo dbSetInfo,
            IDataHelper dataHelper)
        {
            if (dbSetInfo == null)
            {
                throw new ArgumentNullException(nameof(dbSetInfo));
            }
            if (dataHelper == null)
            {
                throw new ArgumentNullException(nameof(dataHelper));
            }

            List<Expando> rows = source?.ToList() ?? [];

            List<FilterItem> filterItems = queryInfo?.filterInfo?.FilterItems;
            if (filterItems != null)
            {
                foreach (FilterItem item in filterItems)
                {
                    Field field = ResolveField(dbSetInfo, item?.fieldName);
                    rows = rows.Where(row => Matches(row, field, item, dataHelper)).ToList();
                }
            }

            int totalCount = rows.Count;

            IOrderedEnumerable<Expando> ordered = null;
            HashSet<string> sortedFields = new(StringComparer.OrdinalIgnoreCase);

            List<SortItem> sortItems = queryInfo?.sortInfo?.SortItems;
            if (sortItems != null)
            {
                foreach (SortItem item in sortItems)
                {
                    Field field = ResolveField(dbSetInfo, item?.fieldName);
                    if (item.sortOrder != SortOrder.ASC && item.sortOrder != SortOrder.DESC)
                    {
                        throw new DomainServiceException($"Invalid sort direction for '{item.fieldName}'.");
                    }
                    bool desc = item.sortOrder == SortOrder.DESC;
                    ordered = AddOrder(ordered, rows, field.fieldName, desc);
                    sortedFields.Add(field.fieldName);
                }
            }

            // Stable paging: append primary key ordering when it is not already part of the sort.
            foreach (Field pk in dbSetInfo.GetPKFields())
            {
                if (sortedFields.Contains(pk.fieldName))
                {
                    continue;
                }
                ordered = AddOrder(ordered, rows, pk.fieldName, desc: false);
                sortedFields.Add(pk.fieldName);
            }

            IEnumerable<Expando> result = ordered != null ? ordered : rows;

            if (dbSetInfo.enablePaging && queryInfo != null && queryInfo.pageIndex >= 0)
            {
                int pageSize = Math.Max(0, queryInfo.pageSize);
                int pageCount = Math.Max(0, queryInfo.pageCount);
                int skipRows, takeRows;
                try
                {
                    skipRows = checked(queryInfo.pageIndex * pageSize);
                    takeRows = checked(pageSize * pageCount);
                }
                catch (OverflowException ex)
                {
                    throw new DomainServiceException("Page range exceeds the supported size.", ex);
                }
                result = result.Skip(skipRows).Take(takeRows);
            }

            return new QueryResult<Expando>(result.ToList(), totalCount);
        }

        private static IOrderedEnumerable<Expando> AddOrder(
            IOrderedEnumerable<Expando> ordered,
            List<Expando> rows,
            string fieldName,
            bool desc)
        {
            Func<Expando, object> selector = row => GetValue(row, fieldName);
            if (ordered == null)
            {
                return desc
                    ? rows.OrderByDescending(selector, ValueComparer.Instance)
                    : rows.OrderBy(selector, ValueComparer.Instance);
            }
            return desc
                ? ordered.ThenByDescending(selector, ValueComparer.Instance)
                : ordered.ThenBy(selector, ValueComparer.Instance);
        }

        private static Field ResolveField(DbSetInfo info, string path)
        {
            string name = (path ?? "").Trim();
            Field field = string.IsNullOrEmpty(name)
                ? null
                : info.fieldInfos.FirstOrDefault(
                    f => string.Equals(f.fieldName, name, StringComparison.OrdinalIgnoreCase));
            if (field == null || !field.GetIsIncludeInResult() || field.fieldType == FieldType.Object)
            {
                throw new DomainServiceException(
                    $"The field '{path}' is not valid for the DbSet '{info.dbSetName}'.");
            }
            return field;
        }

        private static bool Matches(Expando row, Field field, FilterItem item, IDataHelper dataHelper)
        {
            List<string> values = item.values ?? [];
            int count = values.Count;
            bool valid = item.kind switch
            {
                FilterType.Equals => count > 0,
                FilterType.Between => count == 2,
                FilterType.StartsWith or FilterType.EndsWith or FilterType.Contains =>
                    count == 1 && field.dataType == DataType.String && values[0] != null,
                FilterType.Gt or FilterType.Lt or FilterType.GtEq or FilterType.LtEq or FilterType.NotEq =>
                    count == 1,
                _ => false
            };
            if (!valid)
            {
                throw new DomainServiceException($"Invalid filter {item.kind} for '{item.fieldName}'.");
            }

            object rowValue = GetValue(row, field.fieldName);
            object Convert(string raw)
            {
                return raw == null ? null : dataHelper.DeserializeField(typeof(Expando), field, raw);
            }

            switch (item.kind)
            {
                case FilterType.Equals:
                    return values.Any(v => ValuesEqual(rowValue, Convert(v), field));
                case FilterType.NotEq:
                    return !ValuesEqual(rowValue, Convert(values[0]), field);
                case FilterType.Between:
                {
                    object low = Convert(values[0]);
                    object high = Convert(values[1]);
                    return rowValue != null && low != null && high != null
                        && CompareValues(rowValue, low) >= 0
                        && CompareValues(rowValue, high) <= 0;
                }
                case FilterType.Gt:
                    return CompareOrFalse(rowValue, Convert(values[0]), field, cmp => cmp > 0);
                case FilterType.GtEq:
                    return CompareOrFalse(rowValue, Convert(values[0]), field, cmp => cmp >= 0);
                case FilterType.Lt:
                    return CompareOrFalse(rowValue, Convert(values[0]), field, cmp => cmp < 0);
                case FilterType.LtEq:
                    return CompareOrFalse(rowValue, Convert(values[0]), field, cmp => cmp <= 0);
                case FilterType.StartsWith:
                {
                    string text = rowValue as string;
                    string value = Convert(values[0]) as string;
                    return text != null && value != null
                        && text.StartsWith(value, StringComparison.OrdinalIgnoreCase);
                }
                case FilterType.EndsWith:
                {
                    string text = rowValue as string;
                    string value = Convert(values[0]) as string;
                    return text != null && value != null
                        && text.EndsWith(value, StringComparison.OrdinalIgnoreCase);
                }
                case FilterType.Contains:
                {
                    string text = rowValue as string;
                    string value = Convert(values[0]) as string;
                    return text != null && value != null
                        && text.IndexOf(value, StringComparison.OrdinalIgnoreCase) >= 0;
                }
                default:
                    throw new DomainServiceException($"Invalid filter {item.kind} for '{item.fieldName}'.");
            }
        }

        private static bool CompareOrFalse(object left, object right, Field field, Func<int, bool> predicate)
        {
            if (left == null || right == null)
            {
                return false;
            }
            return predicate(CompareValues(left, right));
        }

        private static bool ValuesEqual(object left, object right, Field field)
        {
            if (left == null && right == null)
            {
                return true;
            }
            if (left == null || right == null)
            {
                return false;
            }
            if (left is string ls && right is string rs)
            {
                return string.Equals(ls, rs, StringComparison.OrdinalIgnoreCase);
            }
            if (left is DateTime ld && right is DateTime rd)
            {
                return ld == rd;
            }
            if (left.GetType() != right.GetType())
            {
                try
                {
                    right = Convert.ChangeType(right, left.GetType(), CultureInfo.InvariantCulture);
                }
                catch
                {
                    // fall through to Equals
                }
            }
            return left.Equals(right);
        }

        private static int CompareValues(object left, object right)
        {
            if (left == null && right == null)
            {
                return 0;
            }
            if (left == null)
            {
                return -1;
            }
            if (right == null)
            {
                return 1;
            }
            if (left is string ls && right is string rs)
            {
                return string.Compare(ls, rs, StringComparison.OrdinalIgnoreCase);
            }
            if (left is IComparable comparable)
            {
                try
                {
                    return comparable.CompareTo(right);
                }
                catch (ArgumentException)
                {
                    // fall through to text comparison
                }
            }
            return string.Compare(
                Convert.ToString(left, CultureInfo.InvariantCulture),
                Convert.ToString(right, CultureInfo.InvariantCulture),
                StringComparison.OrdinalIgnoreCase);
        }

        private static object GetValue(Expando row, string fieldName)
        {
            return row != null && row.TryGetValue(fieldName, out object value) ? value : null;
        }
    }
}
