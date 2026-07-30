using System;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Тип метода у сервиса
    /// </summary>
    [Flags]
    public enum MethodType
    {
        /// <summary>
        /// Не установлен
        /// </summary>
        None = 0,

        /// <summary>
        /// Запрос
        /// </summary>
        Query = 1,

        /// <summary>
        /// Вызов действия
        /// </summary>
        Invoke = 2,

        /// <summary>
        /// Вставка
        /// </summary>
        Insert = 4,

        /// <summary>
        /// Обновление (update)
        /// </summary>
        Update = 8,

        /// <summary>
        /// Удаление
        /// </summary>
        Delete = 16,

        /// <summary>
        /// Валидация
        /// </summary>
        Validate = 32,

        /// <summary>
        /// Запрос обновления (refresh)
        /// </summary>
        Refresh = 64
    }
}
