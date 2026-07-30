namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Тип данных
    /// </summary>
    public enum DataType
    {
        /// <summary>
        /// Любой
        /// </summary>
        None = 0,
        
        /// <summary>
        /// Строка
        /// </summary>
        String = 1,
        
        /// <summary>
        /// Булевый тип
        /// </summary>
        Bool = 2,
        
        /// <summary>
        /// Целое число
        /// </summary>
        Integer = 3,
        
        /// <summary>
        /// С плавающей точкой (точное)
        /// </summary>
        Decimal = 4,

        /// <summary>
        /// С плавающей точкой
        /// </summary>
        Float = 5,

        /// <summary>
        /// Дата + Время
        /// </summary>
        DateTime = 6,

        /// <summary>
        /// Дата
        /// </summary>
        Date = 7,
        
        /// <summary>
        /// Время
        /// </summary>
        Time = 8,

        /// <summary>
        /// UUID
        /// </summary>
        Guid = 9,

        /// <summary>
        /// Двоичное
        /// </summary>
        Binary = 10
    }
}
