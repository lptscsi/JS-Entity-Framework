using System.Collections.Generic;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Associates related entities with their result set.</summary>
    public class SubResult
    {
        /// <summary>Selects the metadata used to serialize these entities.</summary>
        public required string dbSetName { get; set; }

        /// <summary>Supplies the related entities before key deduplication.</summary>
        public IEnumerable<object> result { get; set; } = [];
    }
}