namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Тип изменения данных
    /// </summary>
    public enum ChangeType
    {
        /// <summary>
        /// Нет изменений
        /// </summary>
        None = 0,
        
        /// <summary>
        /// Добавление
        /// </summary>
        Added = 1,
        
        /// <summary>
        /// Обновление
        /// </summary>
        Updated = 2,
        
        /// <summary>
        /// Удаление
        /// </summary>
        Deleted = 3
    }
}
