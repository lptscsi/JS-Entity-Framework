namespace RIAPP.DataService.Core.Types
{
    /// <summary>Requests a fresh copy of the row identified by its key.</summary>
    public class RefreshRequest : IUseCaseRequest<RefreshResponse>
    {
        /// <summary>Names the set containing the row.</summary>
        public string dbSetName { get; set; }

        /// <summary>Supplies the key and fields to reload.</summary>
        public RowInfo rowInfo { get; set; }

#pragma warning disable IDE1006 // Naming Styles
        /// <summary>Holds the resolved set definition during refresh.</summary>
        internal DbSetInfo _dbSetInfo { get; set; }
#pragma warning restore IDE1006 // Naming Styles
    }
}