namespace RIAPP.Messaging.Diagnostics
{
    /// <summary>
    /// Интерфейс для хранения заголовков
    /// </summary>
    public interface IActivityHeaders
    {
        /// <summary>
        /// Количество заголовков
        /// </summary>
        int Count { get; }

        /// <summary>
        /// Список заголовков
        /// </summary>
        List<ActivityHeader> Headers { get; init; }

        /// <summary>
        /// Добавляет заголовок по имени
        /// </summary>
        /// <param name="key"></param>
        /// <param name="val"></param>
        /// <exception cref="ArgumentNullException"></exception>
        void Add(ActivityHeader header);

        /// <summary>
        /// Добавляет заголовок
        /// </summary>
        /// <param name="header"></param>
        void Add(string key, string val);

        /// <summary>
        /// Возвращает последний добавленный заголовок
        /// </summary>
        /// <param name="key"></param>
        /// <returns></returns>
        /// <exception cref="KeyNotFoundException"></exception>
        string? GetLastValue(string key);

        /// <summary>
        /// Пробует получить последний добавленный заголовок
        /// </summary>
        /// <param name="key"></param>
        /// <param name="lastValue"></param>
        /// <returns></returns>
        bool TryGetLastValue(string key, out string? lastValue);


        /// <summary>
        /// Удаляет заголовок
        /// </summary>
        /// <param name="key"></param>
        void Remove(string key);
    }
}
