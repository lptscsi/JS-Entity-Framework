using System.Collections.Generic;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Дополнительный набор данных
    /// </summary>
    public class Subset
    {
        /// <summary>
        /// Имена колонок
        /// </summary>
        public IEnumerable<Column> columns { get; set; } = [];

        /// <summary>
        /// Список записей
        /// </summary>
        public IEnumerable<Row> rows { get; set; } = [];

        /// <summary>
        /// Имя набора данных
        /// </summary>
        public required string dbSetName { get; set; }
    }
}