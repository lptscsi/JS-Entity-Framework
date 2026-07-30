namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Действие при удалении
    /// </summary>
    public enum DeleteAction
    {
        /// <summary>
        /// Ничего
        /// </summary>
        NoAction = 0,
        
        /// <summary>
        /// Каскад
        /// </summary>
        Cascade = 1,

        /// <summary>
        /// Установка в Null
        /// </summary>
        SetNulls = 2
    }
}
