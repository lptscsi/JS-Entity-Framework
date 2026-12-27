using System.Collections.Generic;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Reports the outcome of processing a change set.</summary>
    /// <param name="request">Original batch whose rows carry the response.</param>
    public class ChangeSetResponse(ChangeSetRequest request)
    {
        /// <summary>Contains submitted rows with refreshed keys and values.</summary>
        public DbSetList dbSets { get; set; } = request.dbSets;

        /// <summary>Describes the batch failure, or is null on success.</summary>
        public ErrorInfo? error { get; set; }

        /// <summary>Carries additional rows to refresh following commit.</summary>
        public IEnumerable<Subset>? subsets { get; set; }
    }
}