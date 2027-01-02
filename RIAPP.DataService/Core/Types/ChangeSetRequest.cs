namespace RIAPP.DataService.Core.Types
{
    /// <summary>Carries a batch of related mutations from the client.</summary>
    public class ChangeSetRequest : IUseCaseRequest<ChangeSetResponse>
    {
        /// <summary>Creates a batch with empty row and association collections.</summary>
        public ChangeSetRequest()
        {
            dbSets = [];
            trackAssocs = [];
        }

        /// <summary>Groups submitted changes by entity set.</summary>
        public DbSetList dbSets { get; set; }
        public string metadataVersion { get; set; }

        /// <summary>Links submitted parent and child rows by client key.</summary>
        public TrackAssocList trackAssocs { get; set; }
    }
}
