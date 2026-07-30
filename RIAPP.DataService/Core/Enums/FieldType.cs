namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Поля
    /// </summary>
    public enum FieldType
    {
        /// <summary>
        /// Обычное
        /// </summary>
        None = 0,
        
        /// <summary>
        /// Только на клиенте
        /// </summary>
        ClientOnly = 1,

        /// <summary>
        /// Вычисляемое
        /// </summary>
        Calculated = 2,

        /// <summary>
        /// Навигация
        /// </summary>
        Navigation = 3,

        /// <summary>
        /// Временной отпечаток
        /// </summary>
        RowTimeStamp = 4,

        /// <summary>
        /// Объект
        /// </summary>
        Object = 5,

        /// <summary>
        /// Вычисляемое на сервере
        /// </summary>
        ServerCalculated = 6
    }
}
