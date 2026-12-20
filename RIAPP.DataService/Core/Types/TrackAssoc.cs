#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Links two submitted rows before their permanent keys are available.</summary>
    public class TrackAssoc
    {
        /// <summary>Selects the relationship in service metadata.</summary>
        public required string assocName { get; set; }

        /// <summary>Identifies the principal by its client key in the parent set.</summary>
        public required string parentKey { get; set; }

        /// <summary>Identifies the dependent by its client key in the child set.</summary>
        public required string childKey { get; set; }
    }
}