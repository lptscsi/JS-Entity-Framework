using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Критерий сортировки
    /// </summary>
    public class SortItem
    {
        /// <summary>
        /// Имя поля
        /// </summary>
        public string fieldName { get; set; } = "";

        /// <summary>
        /// Направление сортировки
        /// </summary>
        [JsonConverter(typeof(JsonStringEnumConverter))]
        public SortOrder sortOrder { get; set; } = SortOrder.ASC;
    }



    /// <summary>
    /// Все критерии сортировки
    /// </summary>
    public class SortInfo
    {
        /// <summary>
        /// Список критериев сортировки
        /// </summary>
        public List<SortItem> SortItems { get; set; } = [];
    }
}