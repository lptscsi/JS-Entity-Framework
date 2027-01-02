using System;
using System.Collections.Generic;
using System.Linq;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Holds handler results before conversion to wire rows.</summary>
    public class QueryResult
    {
        private readonly Lazy<SubResultList> _subResults = new(() => [], true);

        /// <summary>Provides the optional count before page limits are applied.</summary>
        public int? totalCount { get; set; }

        /// <summary>Supplies the entity sequence to convert.</summary>
        public IEnumerable<object> result { get; set; } = [];

        /// <summary>Carries optional handler-specific data for the caller.</summary>
        public object? extraInfo { get; set; }
        public PageBoundaries? page { get; set; }
        public object? extensions { get; set; }

        /// <summary>Supplies related entities grouped by set.</summary>
        public SubResultList subResults => _subResults.Value;
    }

    /// <summary>Wraps a typed sequence for the query middleware.</summary>
    /// <typeparam name="T">Entity type returned by the handler.</typeparam>
    public class QueryResult<T> : QueryResult
        where T : class
    {
        /// <summary>Creates an empty result without a total count.</summary>
        public QueryResult()
            : this(Enumerable.Empty<T>(), null)
        {
        }

        /// <summary>Wraps a sequence without computing its size.</summary>
        /// <param name="result">Entities to expose through the query.</param>
        public QueryResult(IEnumerable<T> result)
            : this(result, null)
        {
        }

        /// <summary>Supplies a result sequence and an optional independent count.</summary>
        /// <param name="result">Entities to expose through the query.</param>
        /// <param name="totalCount">Filtered count before paging, or null if omitted.</param>
        public QueryResult(IEnumerable<T> result, int? totalCount)
        {
            base.result = result;
            base.totalCount = totalCount;
        }

        /// <summary>Exposes the handler's typed sequence.</summary>
        /// <returns>The original sequence without additional enumeration.</returns>
        public IEnumerable<T> getResult()
        {
            return (IEnumerable<T>)result;
        }
    }
}
