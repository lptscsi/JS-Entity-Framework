namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Разрешения на доступ к методам сервиса
    /// </summary>
    public class Permissions
    {
        /// <summary>
        /// Список разрешений
        /// </summary>
        public PermissionList items { get; set; } = [];
    }
}