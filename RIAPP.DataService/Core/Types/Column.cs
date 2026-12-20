#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Describes one position in a serialized result row.</summary>
    public class Column
    {
        /// <summary>Names the field at this position.</summary>
        public string? name { get; set; }

        /// <summary>Describes the child columns of a complex value.</summary>
        public Column[]? nested { get; set; }
    }
}