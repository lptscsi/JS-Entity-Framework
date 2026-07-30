using System;
using System.Collections.Generic;
using System.Linq;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Результат выполнения запроса на выборку данных
    /// </summary>
    public class QueryResult
    {
        private readonly Lazy<SubResultList> _subResults = new(() => [], true);

        /// <summary>
        /// Общее количество записей
        /// </summary>
        public int? totalCount { get; set; }

        /// <summary>
        /// Результат (записи)
        /// </summary>
        public IEnumerable<object> result { get; set; } = [];

        /// <summary>
        /// Дополнительные данные (любой формат)
        /// </summary>
        public object? extraInfo { get; set; }

        /// <summary>
        /// Добавочные наборы данных
        /// </summary>
        public SubResultList subResults => _subResults.Value;
    }

    /// <summary>
    /// Результат выполнения запросса
    /// </summary>
    /// <typeparam name="T"></typeparam>
    public class QueryResult<T> : QueryResult
        where T : class
    {
        public QueryResult()
            : this(Enumerable.Empty<T>(), null)
        {
        }

        public QueryResult(IEnumerable<T> result)
            : this(result, null)
        {
        }

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="result"></param>
        /// <param name="totalCount"></param>
        public QueryResult(IEnumerable<T> result, int? totalCount)
        {
            base.result = result;
            base.totalCount = totalCount;
        }

        /// <summary>
        /// Возвращает результат
        /// </summary>
        /// <returns></returns>
        public IEnumerable<T> getResult()
        {
            return (IEnumerable<T>)result;
        }
    }
}