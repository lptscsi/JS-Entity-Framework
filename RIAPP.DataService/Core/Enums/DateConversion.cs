namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Тип конвертации даты
    /// </summary>
    public enum DateConversion
    {
        /// <summary>
        /// Без конвертации
        /// </summary>
        None = 0,
        
        /// <summary>
        /// Локальное серверное, в локальное клиентское
        /// </summary>
        ServerLocalToClientLocal = 1,

        /// <summary>
        /// UTC в локальное клиентское
        /// </summary>
        UtcToClientLocal = 2
    }

}
