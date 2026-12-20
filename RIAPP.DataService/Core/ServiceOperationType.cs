namespace RIAPP.DataService.Core
{
    /// <summary>Classifies the request held in the ambient context.</summary>
    public enum ServiceOperationType
    {
        /// <summary>No operation is active.</summary>
        None,
        /// <summary>Execute a query against an entity set.</summary>
        Query,
        /// <summary>Process a submitted batch of row changes.</summary>
        SaveChanges,
        /// <summary>Reload a row by key.</summary>
        RowRefresh,
        /// <summary>Call an exposed service method.</summary>
        InvokeMethod
    }
}