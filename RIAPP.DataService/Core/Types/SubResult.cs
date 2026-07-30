using System.Collections.Generic;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Дополнительный результат набора данных
    /// </summary>
    public class SubResult
    {
        public required string dbSetName { get; set; }

        /// <summary>
        /// Записи набора данных
        /// </summary>
        public IEnumerable<object> result { get; set; } = [];
    }
}