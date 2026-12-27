using System;
using System.Linq;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Separates a deferred page query from optional counting.</summary>
    /// <typeparam name="TData">Type of each result item.</typeparam>
    /// <param name="data">Filtered and paged query to enumerate.</param>
    /// <param name="count">Deferred callback that returns the optional filtered count.</param>
    public class PerformQueryResult<TData>(IQueryable<TData> data, Func<Task<int?>> count)
    {
        /// <summary>Provides the deferred query after filtering, sorting and paging.</summary>
        public readonly IQueryable<TData> Data = data;

        /// <summary>Runs the count callback on demand, yielding null when counting was omitted.</summary>
        public readonly Func<Task<int?>> CountAsync = count;
    }
}
