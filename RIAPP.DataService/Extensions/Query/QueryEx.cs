using Microsoft.AspNetCore.Routing.Matching;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Resources;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Linq.Dynamic.Core;
using System.Text;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.Query
{
    /// <summary>Builds metadata-aware queries and accesses the active request's entity versions.</summary>
    public static class QueryEx
    {
        /// <summary>Retrieves the active row's original values.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <returns>The original entity cast to the requested type.</returns>
        public static T GetOriginal<T>(this IDataServiceComponent dataService)
            where T : class
        {
            return RequestContext.Current.GetOriginal<T>();
        }

        /// <summary>Finds a submitted parent for the active row.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <returns>The matching parent model or null.</returns>
        public static T GetParent<T>(this IDataServiceComponent dataService)
            where T : class
        {
            return RequestContext.Current.GetParent<T>();
        }

        /// <summary>Retrieves the read operation in the current request context.</summary>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <returns>The query request associated with the current operation.</returns>
        public static QueryRequest GetCurrentQueryInfo(this IDataServiceComponent dataService)
        {
            return RequestContext.Current.CurrentQueryInfo;
        }

        /// <summary>Resolves declared field paths and builds a multi-column ordering.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <param name="entities">Source query before this operation.</param>
        /// <param name="sort">Ordered list of fields and directions, or null to preserve the input order.</param>
        /// <returns>A deferred ordered query or the source when no criteria are supplied.</returns>
        /// <exception cref="RIAPP.DataService.Core.Exceptions.DomainServiceException">The entity set is ambiguous, a field is unavailable or a direction is invalid.</exception>
        public static IQueryable<T> PerformSort<T>(this IDataServiceComponent dataService, IQueryable<T> entities,
            SortInfo sort)
            where T : class
        {
            if (sort?.SortItems == null || sort.SortItems.Count == 0)
                return entities;

            var info = (Utils.RequestCallContext.CurrentContext?.CurrentQueryInfo?.GetDbSetInfo()) 
                ?? throw new DomainServiceException($"Cannot resolve sort metadata for {typeof(T).Name}.");
            List<string> order = [];
            foreach (var item in sort.SortItems)
            {
                ResolveField(info, item?.fieldName, typeof(T), out _);
                order.Add(item.sortOrder switch
                {
                    SortOrder.ASC => item.fieldName,
                    SortOrder.DESC => item.fieldName + " DESC",
                    _ => throw new DomainServiceException($"Invalid sort direction for '{item.fieldName}'.")
                });
            }
            return entities.OrderBy(string.Join(",", order));
        }

        /// <summary>Resolves each segment of a field path before dynamic query construction.</summary>
        /// <param name="info">Entity set declaring the path.</param>
        /// <param name="path">Dot-separated field name to validate.</param>
        /// <param name="entity">CLR type at the root of the path.</param>
        /// <param name="owner">CLR type declaring the final path segment.</param>
        /// <returns>The final scalar field.</returns>
        /// <exception cref="RIAPP.DataService.Core.Exceptions.DomainServiceException">The path contains an unknown or excluded field or ends in an object.</exception>
        private static Field ResolveField(DbSetInfo info, string path, Type entity, out Type owner)
        {
            owner = entity;
            Field field = null;
            IFieldsList fields = info.fieldInfos;
            foreach (string part in (path ?? "").Split('.'))
            {
                if (field != null)
                {
                    fields = field.nested;
                    owner = owner?.GetProperty(field.fieldName)?.PropertyType;
                }
                field = fields?.FirstOrDefault(f => f.fieldName == part);
                if (field == null || !field.GetIsIncludeInResult() || string.IsNullOrEmpty(part))
                    throw new DomainServiceException(string.Format(ErrorStrings.ERR_REC_FIELDNAME_INVALID, info.dbSetName, path));
            }
            if (field.fieldType == FieldType.Object || owner == null)
                throw new DomainServiceException(string.Format(ErrorStrings.ERR_REC_FIELDNAME_INVALID, info.dbSetName, path));
            return field;
        }

        /// <summary>Combines metadata-validated conditions using parameterized values.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <param name="entities">Source query before this operation.</param>
        /// <param name="filter">Conditions to apply, or null for no filtering.</param>
        /// <param name="dbInfo">Entity set metadata for this query.</param>
        /// <returns>A deferred filtered query or the source when there are no conditions.</returns>
        /// <exception cref="RIAPP.DataService.Core.Exceptions.DomainServiceException">The field, operator or operand list is invalid.</exception>
        /// <remarks>Equality accepts one or more alternatives. Between requires two operands. Other comparisons require one. String operations require a string field and one non-null value.</remarks>
        public static IQueryable<T> PerformFilter<T>(this IDataServiceComponent dataService, IQueryable<T> entities,
            FilterInfo filter, DbSetInfo dbInfo)
            where T : class
        {
            Utils.IDataHelper dataHelper = dataService.ServiceContainer.DataHelper;
            IQueryable<T> result = entities;
            if (filter == null || filter.FilterItems == null || filter.FilterItems.Count == 0)
            {
                return result;
            }

            int cnt = 0;
            StringBuilder sb = new();
            LinkedList<object> filterParams = new();
            foreach (FilterItem filterItem in filter.FilterItems)
            {
                Field field = ResolveField(dbInfo, filterItem?.fieldName, typeof(T), out Type owner);
                int count = filterItem.values?.Count ?? 0;
                bool valid = filterItem.kind switch
                {
                    FilterType.Equals => count > 0,
                    FilterType.Between => count == 2,
                    FilterType.StartsWith or FilterType.EndsWith or FilterType.Contains =>
                        count == 1 && field.dataType == DataType.String && filterItem.values[0] != null,
                    FilterType.Gt or FilterType.Lt or FilterType.GtEq or FilterType.LtEq or FilterType.NotEq => count == 1,
                    _ => false
                };
                if (!valid)
                    throw new DomainServiceException($"Invalid filter {filterItem.kind} for '{filterItem.fieldName}'.");

                if (cnt > 0)
                {
                    sb.Append(" and ");
                }

                switch (filterItem.kind)
                {
                    case FilterType.Equals:
                        if (filterItem.values.Count == 1)
                        {
                            sb.AppendFormat("{0}=@{1}", filterItem.fieldName, cnt++);
                            filterParams.AddLast(dataHelper.DeserializeField(owner, field, filterItem.values.FirstOrDefault()));
                        }
                        else
                        {
                            string args = string.Join(",", filterItem.values.Select(v => string.Format("@{0}", cnt++)));
                            sb.AppendFormat("({0} in ({1}))", filterItem.fieldName, args);

                            foreach (string v in filterItem.values)
                            {
                                filterParams.AddLast(dataHelper.DeserializeField(owner, field, v));
                            }
                        }
                        break;
                    case FilterType.StartsWith:
                        sb.AppendFormat("{0}.StartsWith(@{1})", filterItem.fieldName, cnt++);
                        filterParams.AddLast(dataHelper.DeserializeField(owner, field, filterItem.values.FirstOrDefault()));
                        break;
                    case FilterType.EndsWith:
                        sb.AppendFormat("{0}.EndsWith(@{1})", filterItem.fieldName, cnt++);
                        filterParams.AddLast(dataHelper.DeserializeField(owner, field, filterItem.values.FirstOrDefault()));
                        break;
                    case FilterType.Contains:
                        sb.AppendFormat("{0}.Contains(@{1})", filterItem.fieldName, cnt++);
                        filterParams.AddLast(dataHelper.DeserializeField(owner, field, filterItem.values.FirstOrDefault()));
                        break;
                    case FilterType.Gt:
                        sb.AppendFormat("{0}>@{1}", filterItem.fieldName, cnt++);
                        filterParams.AddLast(dataHelper.DeserializeField(owner, field, filterItem.values.FirstOrDefault()));
                        break;
                    case FilterType.Lt:
                        sb.AppendFormat("{0}<@{1}", filterItem.fieldName, cnt++);
                        filterParams.AddLast(dataHelper.DeserializeField(owner, field, filterItem.values.FirstOrDefault()));
                        break;
                    case FilterType.GtEq:
                        sb.AppendFormat("{0}>=@{1}", filterItem.fieldName, cnt++);
                        filterParams.AddLast(dataHelper.DeserializeField(owner, field, filterItem.values.FirstOrDefault()));
                        break;
                    case FilterType.LtEq:
                        sb.AppendFormat("{0}<=@{1}", filterItem.fieldName, cnt++);
                        filterParams.AddLast(dataHelper.DeserializeField(owner, field, filterItem.values.FirstOrDefault()));
                        break;
                    case FilterType.NotEq:
                        sb.AppendFormat("{0}!=@{1}", filterItem.fieldName, cnt++);
                        filterParams.AddLast(dataHelper.DeserializeField(owner, field, filterItem.values.FirstOrDefault()));
                        break;
                    case FilterType.Between:
                        sb.AppendFormat("({0}>=@{1} and {0}<=@{2})", filterItem.fieldName, cnt++, cnt++);
                        filterParams.AddLast(dataHelper.DeserializeField(owner, field, filterItem.values.FirstOrDefault()));
                        filterParams.AddLast(dataHelper.DeserializeField(owner, field, filterItem.values.LastOrDefault()));
                        break;
                }
            }

            result = entities.Where(sb.ToString(), [.. filterParams]);
            return result;
        }

        /// <summary>Limits a query to consecutive pages and adds primary keys as ordering tie-breakers.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <param name="entities">Source query before this operation.</param>
        /// <param name="pageIndex">Zero-based first page, or a negative number to bypass paging.</param>
        /// <param name="pageSize">Rows per page, with negative values treated as zero.</param>
        /// <param name="pageCount">Number of consecutive pages, with negative values treated as zero.</param>
        /// <param name="dbInfo">Entity set metadata for this query.</param>
        /// <returns>The deferred page range or the unchanged query when paging is bypassed.</returns>
        /// <exception cref="RIAPP.DataService.Core.Exceptions.DomainServiceException">The offset or row limit exceeds the range of a signed 32-bit integer.</exception>
        /// <remarks>Disabled paging or a negative <paramref name="pageIndex"/> leaves the source unchanged.</remarks>
        public static IQueryable<T> GetPage<T>(this IDataServiceComponent dataService, IQueryable<T> entities, int pageIndex,
            int pageSize, int pageCount, DbSetInfo dbInfo)
            where T : class
        {
            IQueryable<T> result = entities;
            if (!dbInfo.enablePaging || pageIndex < 0)
            {
                return result;
            }

            pageSize = Math.Max(0, pageSize);
            int skipRows, takeRows;
            try
            {
                skipRows = checked(pageIndex * pageSize);
                takeRows = checked(pageSize * Math.Max(0, pageCount));
            }
            catch (OverflowException ex)
            {
                throw new DomainServiceException("Page range exceeds the supported size.", ex);
            }

            // Query providers can implement IOrderedQueryable even before an order is specified.
            bool ordered = entities.Expression is System.Linq.Expressions.MethodCallExpression call
                && call.Method.DeclaringType == typeof(Queryable)
                && call.Method.Name is "OrderBy" or "OrderByDescending" or "ThenBy" or "ThenByDescending";
            foreach (Field key in dbInfo.GetPKFields())
            {
                result = ordered ? ((IOrderedQueryable<T>)result).ThenBy(key.fieldName) : result.OrderBy(key.fieldName);
                ordered = true;
            }
            return result.Skip(skipRows).Take(takeRows);
        }

        /// <summary>Captures the filtered source for counting before applying order and page limits.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <param name="entities">Source query before this operation.</param>
        /// <param name="totalCountQuery">Filtered query before sorting and paging, or null if no count was requested.</param>
        /// <returns>The deferred data query.</returns>
        private static IQueryable<T> PerformQuery<T>(this IDataServiceComponent dataService, IQueryable<T> entities, out IQueryable<T> totalCountQuery)
           where T : class
        {
            totalCountQuery = null;
            RequestContext reqCtxt = RequestContext.Current;
            QueryRequest queryInfo = reqCtxt.CurrentQueryInfo;
            entities = PerformFilter(dataService, entities, queryInfo.filterInfo, queryInfo.GetDbSetInfo());
            if (queryInfo.isIncludeTotalCount)
            {
                totalCountQuery = entities;
            }
            entities = PerformSort(dataService, entities, queryInfo.sortInfo);
            entities = GetPage(dataService, entities, queryInfo.pageIndex, queryInfo.pageSize, queryInfo.pageCount, queryInfo.GetDbSetInfo());
            return entities;
        }

        /// <summary>Applies the current request's filters, ordering and paging without running a count.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <param name="entities">Source query before this operation.</param>
        /// <returns>The deferred data query.</returns>
        public static IQueryable<T> PerformQuery<T>(this IDataServiceComponent dataService, IQueryable<T> entities)
           where T : class
        {
            return PerformQuery(dataService, entities, out IQueryable<T> countQuery);
        }

        /// <summary>Builds the requested page with a separately callable asynchronous count.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <param name="entities">Source query before this operation.</param>
        /// <param name="totalCountFunc">Asynchronous count provider, or null to omit counting.</param>
        /// <returns>The deferred query and a callback returning null when counting is unavailable or omitted.</returns>
        /// <remarks>The callback runs only when invoked. The caller can capture a cancellation token in <paramref name="totalCountFunc"/> for the provider.</remarks>
        public static PerformQueryResult<T> PerformQuery<T>(this IDataServiceComponent dataService, IQueryable<T> entities, Func<IQueryable<T>, Task<int>> totalCountFunc)
            where T : class
        {
            IQueryable<T> result = PerformQuery(dataService, entities, out IQueryable<T> countQuery);
            Func<Task<int?>> dataCount = () => Task.FromResult<int?>(null);

            if (countQuery != null && totalCountFunc != null)
            {
                dataCount = async () => await totalCountFunc(countQuery);
            }
            return new PerformQueryResult<T>(result, dataCount);
        }


        /// <summary>Builds the requested page and synchronously fills a missing count when requested.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <param name="entities">Source query before this operation.</param>
        /// <param name="totalCount">Existing count to reuse, or null to compute a requested count.</param>
        /// <returns>The deferred data query with the count already resolved if required.</returns>
        public static IQueryable<T> PerformQuery<T>(this IDataServiceComponent dataService, IQueryable<T> entities, ref int? totalCount)
            where T : class
        {
            IQueryable<T> result = PerformQuery(dataService, entities, out IQueryable<T> countQuery);

            if (countQuery != null && !totalCount.HasValue)
            {
                totalCount = countQuery.Count();
            }
            return result;
        }

        /// <summary>Builds a refresh query from the row's submitted key fields.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <param name="entities">Source query before this operation.</param>
        /// <param name="info">Refresh request containing the row key.</param>
        /// <returns>The deferred query restricted to the supplied key.</returns>
        public static IQueryable<T> GetRefreshedEntityQuery<T>(this IDataServiceComponent dataService, IQueryable<T> entities, RefreshRequest info)
            where T : class
        {
            Utils.IDataHelper dataHelper = dataService.ServiceContainer.DataHelper;
            object[] keyValue = info.rowInfo.GetPKValues(dataHelper);
            return FindEntityQuery(entities, info.rowInfo, keyValue);
        }

        /// <summary>Counts entities satisfying the field filters without page limits.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <param name="entities">Source query before this operation.</param>
        /// <param name="filter">Conditions to apply, or null for no filtering.</param>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <returns>The number of matching rows.</returns>
        public static int? GetTotalCount<T>(this IDataServiceComponent dataService, IQueryable<T> entities, FilterInfo filter, DbSetInfo dbSetInfo)
            where T : class
        {
            IQueryable filtered_entities = PerformFilter(dataService, entities, filter, dbSetInfo);
            return filtered_entities.Count();
        }

        /// <summary>Restricts the source to a complete entity key using parameterized comparisons.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="entities">Source query before this operation.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <param name="pkValues">Key components in primary key order.</param>
        /// <returns>A deferred query for the supplied primary key.</returns>
        /// <exception cref="RIAPP.DataService.Core.Exceptions.DomainServiceException">The key array is null, empty or contains a null component.</exception>
        public static IQueryable<T> FindEntityQuery<T>(IQueryable<T> entities, RowInfo rowInfo, object[] pkValues)
        {
            string predicate = rowInfo.GetWherePKPredicate();

            if (pkValues == null || pkValues.Length < 1 || pkValues.Any(kv => kv == null))
            {
                throw new DomainServiceException(string.Format(ErrorStrings.ERR_ROWINFO_PKVAL_INVALID,
                    rowInfo.GetDbSetInfo().GetEntityType().Name, string.Join(";", pkValues ?? [])));
            }

            return entities.Where(predicate, pkValues);
        }
    }
}
