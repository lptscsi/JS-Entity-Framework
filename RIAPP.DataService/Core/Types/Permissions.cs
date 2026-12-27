namespace RIAPP.DataService.Core.Types
{
    /// <summary>Reports the current principal's access to entity sets.</summary>
    public class Permissions
    {
        /// <summary>Lists per-set permissions for the active principal.</summary>
        public PermissionList items { get; set; } = [];
    }
}