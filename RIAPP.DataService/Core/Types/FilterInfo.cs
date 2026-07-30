using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Отдельный элемент выражения для фильтра
    /// </summary>
    public class FilterItem
    {
        /// <summary>
        /// Имя поля
        /// </summary>
        public string fieldName { get; set; } = "";

        /// <summary>
        /// Значения поля для фильтра
        /// </summary>
        public List<string> values { get; set; } = [];

        /// <summary>
        /// Оператор для фильтра
        /// </summary>
        [JsonConverter(typeof(JsonStringEnumConverter))]
        public FilterType kind { get; set; } = FilterType.Equals;
    }

    /// <summary>
    /// Данные для фильтра
    /// </summary>
    public class FilterInfo
    {
        /// <summary>
        /// Элементы фильтра
        /// </summary>
        public List<FilterItem> FilterItems { get; set; } = [];
    }
}