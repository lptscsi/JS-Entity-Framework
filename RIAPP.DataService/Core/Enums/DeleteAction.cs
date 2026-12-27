namespace RIAPP.DataService.Core.Types
{
    /// <summary>Describes how deletion of a parent affects its children.</summary>
    public enum DeleteAction
    {
        /// <summary>Leave dependent rows unchanged.</summary>
        NoAction = 0,
        
        /// <summary>Delete dependent rows with their parent.</summary>
        Cascade = 1,

        /// <summary>Clear the foreign key fields on dependent rows.</summary>
        SetNulls = 2
    }
}
