using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Defines a comparison applied to one query field.</summary>
    public class FilterItem
    {
        /// <summary>Names a declared field or nested field path.</summary>
        public string fieldName { get; set; } = "";

        /// <summary>Supplies the serialized comparison operands.</summary>
        /// <value>Equality accepts one or more alternatives. Between takes two inclusive bounds. Other operators require one operand.</value>
        public List<string> values { get; set; } = [];

        /// <summary>Selects the comparison operator.</summary>
        [JsonConverter(typeof(JsonStringEnumConverter))]
        public FilterType kind { get; set; } = FilterType.Equals;
    }

    /// <summary>Groups the comparisons applied to a query.</summary>
    public class FilterInfo
    {
        /// <summary>Lists conditions combined with logical AND.</summary>
        public List<FilterItem> FilterItems { get; set; } = [];
    }
}