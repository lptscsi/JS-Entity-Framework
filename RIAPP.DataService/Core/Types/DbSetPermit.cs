namespace RIAPP.DataService.Core.Types
{
    /// <summary>Reports row operations available to a caller for one set.</summary>
    public class DbSetPermit
    {
        /// <summary>Identifies the set to which these permissions apply.</summary>
        public required string dbSetName { get; set; }

        /// <summary>Indicates whether the caller can insert rows.</summary>
        public required bool canAddRow { get; set; }

        /// <summary>Indicates whether the caller can update rows.</summary>
        public required bool canEditRow { get; set; }

        /// <summary>Indicates whether the caller can remove rows.</summary>
        public required bool canDeleteRow { get; set; }

        /// <summary>Indicates whether the caller can reload a row.</summary>
        public required bool canRefreshRow { get; set; }
    }
}