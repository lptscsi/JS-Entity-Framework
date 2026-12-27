using System.Collections.Generic;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Carries related rows projected into the client wire format.</summary>
    public class Subset
    {
        /// <summary>Defines the positions of the subset's field values.</summary>
        public IEnumerable<Column> columns { get; set; } = [];

        /// <summary>Contains the first row for each distinct serialized key.</summary>
        public IEnumerable<Row> rows { get; set; } = [];

        /// <summary>Identifies the set described by these columns.</summary>
        public required string dbSetName { get; set; }
    }
}