#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Describes one field in a submitted change or refresh.</summary>
    public class ValueChange
    {
        /// <summary>Contains the current serialized field value.</summary>
        public string? val { get; set; }

        /// <summary>Preserves the original serialized value for comparison.</summary>
        public string? orig { get; set; }

        /// <summary>Identifies the field within its containing object.</summary>
        public string fieldName { get; set; } = "";

        /// <summary>Combines change, original-value and refresh indicators.</summary>
        /// <value>A combination of <see cref="ValueFlags"/> values.</value>
        public int flags { get; set; } = 0;

        /// <summary>Holds changes to members of a complex field.</summary>
        public ValuesList? nested { get; set; }
    }
}