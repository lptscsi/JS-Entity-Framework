namespace RIAPP.DataService.Core.Types
{
    /// <summary>Identifies a field's role in materialization and updates.</summary>
    public enum FieldType
    {
        /// <summary>Ordinary stored field.</summary>
        None = 0,
        
        /// <summary>Client-managed field omitted from server results.</summary>
        ClientOnly = 1,

        /// <summary>Computed client field based on other values.</summary>
        Calculated = 2,

        /// <summary>Relationship reference populated through an association.</summary>
        Navigation = 3,

        /// <summary>Version field used to detect concurrent updates.</summary>
        RowTimeStamp = 4,

        /// <summary>Complex field containing nested values.</summary>
        Object = 5,

        /// <summary>Value supplied by the server rather than the client.</summary>
        ServerCalculated = 6
    }
}
