namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Тип оператора фильтра
    /// </summary>
    public enum FilterType
    {
        /// <summary>
        /// Равно
        /// </summary>
        Equals = 0,

        /// <summary>
        /// Между
        /// </summary>
        Between = 1,

        /// <summary>
        /// Начинается с
        /// </summary>
        StartsWith = 2,

        /// <summary>
        /// Кончается на
        /// </summary>
        EndsWith = 3,

        /// <summary>
        /// Содержит
        /// </summary>
        Contains = 4,

        /// <summary>
        /// Больше
        /// </summary>
        Gt = 5,

        /// <summary>
        /// Меньше
        /// </summary>
        Lt = 6,

        /// <summary>
        /// Больше или равно
        /// </summary>
        GtEq = 7,

        /// <summary>
        /// Меньше или равно
        /// </summary>
        LtEq = 8,

        /// <summary>
        /// Не равно
        /// </summary>
        NotEq = 9
    }
}
