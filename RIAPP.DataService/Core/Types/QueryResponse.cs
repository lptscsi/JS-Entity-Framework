using System.Collections.Generic;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Ответ на <see cref="QueryRequest"/>
    /// </summary>
    public class QueryResponse
    {
        /// <summary>
        /// Имя колонок набора данных
        /// </summary>
        public required IEnumerable<Column> columns { get; set; }

        /// <summary>
        /// Записи набора данных
        /// </summary>
        public required IEnumerable<Row> rows { get; set; }

        /// <summary>
        /// Индекс страницы данных
        /// </summary>
        public int? pageIndex { get; set; }

        /// <summary>
        /// Количество страниц данных
        /// </summary>
        public int? pageCount { get; set; }

        /// <summary>
        /// Имя набора данных
        /// </summary>
        public required string dbSetName { get; set; }

        /// <summary>
        /// Полное количество записей
        /// </summary>
        public int? totalCount { get; set; }

        /// <summary>
        /// Дополнительные данные (любой формат)
        /// </summary>
        public object? extraInfo { get; set; }

        /// <summary>
        /// Ошибка (если есть)
        /// </summary>
        public ErrorInfo? error { get; set; }

        /// <summary>
        /// Добавочные наборы данных присоединенные к данному результату
        /// </summary>
        public IEnumerable<Subset>? subsets { get; set; }
    }
}