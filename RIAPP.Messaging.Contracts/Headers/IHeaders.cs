namespace RIAPP.Messaging.Contracts.Headers
{
    /// <summary>
    /// Интерфейс для заголовков сообщений
    /// </summary>
    public interface IHeaders
    {
        /// <summary>
        /// Возвращает кол-во заголовков
        /// </summary>
        public int Count { get; }

        /// <summary>
        /// Returns all available headers
        /// </summary>
        IEnumerable<KeyValuePair<string, string>> GetAll();

        /// Возвращает последний добавленный заголовок
        /// </summary>
        /// <param name="key"></param>
        /// <returns></returns>
        /// <exception cref="KeyNotFoundException"></exception>
        string? GetValue(string key);
    }
}
