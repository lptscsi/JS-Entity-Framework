#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Информация о колонке таблицы
    /// </summary>
    public class Column
    {
        /// <summary>
        /// Имя поля
        /// </summary>
        public string? name { get; set; }

        /// <summary>
        /// Список вложенных колонок (для сложных типов) или null
        /// </summary>
        public Column[]? nested { get; set; }
    }
}