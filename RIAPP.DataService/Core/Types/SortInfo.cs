using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Defines one ordering criterion.</summary>
    public class SortItem
    {
        /// <summary>Specifies the registered field path to sort by.</summary>
        public string fieldName { get; set; } = "";

        /// <summary>Selects ascending or descending order.</summary>
        [JsonConverter(typeof(JsonStringEnumConverter))]
        public SortOrder sortOrder { get; set; } = SortOrder.ASC;
    }



    /// <summary>Describes the order of rows in a query.</summary>
    public class SortInfo
    {
        /// <summary>Lists sort criteria from highest to lowest priority.</summary>
        public List<SortItem> SortItems { get; set; } = [];
    }
}