namespace RIAPP.DataService.Core.Types
{
    /// <summary>Groups rows belonging to the same metadata set.</summary>
    public class DbSet
    {
        /// <summary>Initializes a row collection for a submitted set.</summary>
        public DbSet()
        {
            rows = [];
        }

        /// <summary>Identifies the set used to interpret the rows.</summary>
        public required string dbSetName { get; set; }

        /// <summary>Contains changes for the named set.</summary>
        public required RowsList rows { get; set; }
    }
}
