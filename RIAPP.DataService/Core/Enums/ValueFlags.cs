using System;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Флаги изменения значения
    /// </summary>
    [Flags]
    public enum ValueFlags : int
    {
        /// <summary>
        /// Не изменялось
        /// </summary>
        None = 0,

        /// <summary>
        /// Изменялось
        /// </summary>
        Changed = 1,

        /// <summary>
        /// Установлено (не пусто)
        /// </summary>
        Setted = 2,

        /// <summary>
        /// Обновлено
        /// </summary>
        Refreshed = 4
    }
}
