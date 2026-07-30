using System;
using System.Linq;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Хранит подготовленное выражение для выполнения запроса
    /// </summary>
    /// <typeparam name="TData"></typeparam>
    /// <param name="data"></param>
    /// <param name="count"></param>
    public class PerformQueryResult<TData>(IQueryable<TData> data, Func<Task<int?>> count)
    {
        /// <summary>
        /// Выражение для данных
        /// </summary>
        public readonly IQueryable<TData> Data = data;

        /// <summary>
        /// Выражение для счетчика записей
        /// </summary>
        public readonly Func<Task<int?>> CountAsync = count;
    }
}
