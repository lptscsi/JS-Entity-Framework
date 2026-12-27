namespace RIAPP.DataService.Core.Types
{
    /// <summary>Describes the mutation requested for a row.</summary>
    public enum ChangeType
    {
        /// <summary>No mutation was specified.</summary>
        None = 0,
        
        /// <summary>Create an entity from client values.</summary>
        Added = 1,
        
        /// <summary>Apply changes to an existing entity.</summary>
        Updated = 2,
        
        /// <summary>Remove an existing entity.</summary>
        Deleted = 3
    }
}
