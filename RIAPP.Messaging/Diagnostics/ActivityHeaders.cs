namespace RIAPP.Messaging.Diagnostics
{
    /// <summary>
    /// Список значений для передачи в виде пар key value
    /// </summary>
    public class ActivityHeaders : IActivityHeaders
    {
        /// <summary>
        /// Список заголовков
        /// </summary>
        public List<ActivityHeader> Headers { get; init; } = new List<ActivityHeader>();

        /// <summary>
        /// Количество заголовков
        /// </summary>
        public int Count => Headers.Count;

        /// <summary>
        /// Добавляет заголовок по имени
        /// </summary>
        /// <param name="key"></param>
        /// <param name="val"></param>
        /// <exception cref="ArgumentNullException"></exception>
        public void Add(string key, string val)
        {
            if (key == null)
            {
                throw new ArgumentNullException("message header key cannot be null.");
            }

            Headers.Add(new ActivityHeader() { Key = key, Value = val });
        }

        /// <summary>
        /// Добавляет заголовок
        /// </summary>
        /// <param name="header"></param>
        public void Add(ActivityHeader header)
        {
            Headers.Add(header);
        }

        /// <summary>
        /// Возвращает последний добавленный заголовок
        /// </summary>
        /// <param name="key"></param>
        /// <returns></returns>
        /// <exception cref="KeyNotFoundException"></exception>
        public string? GetLastValue(string key)
        {
            if (TryGetLastValue(key, out var lastHeader))
            {
                return lastHeader;
            }

            throw new KeyNotFoundException("The key " + key + " was not present in the headers collection.");
        }

        /// <summary>
        /// Пробует получить последний добавленный заголовок
        /// </summary>
        /// <param name="key"></param>
        /// <param name="lastValue"></param>
        /// <returns></returns>
        public bool TryGetLastValue(string key, out string? lastValue)
        {
            for (int num = Headers.Count - 1; num >= 0; num--)
            {
                if (Headers[num].Key == key)
                {
                    lastValue = Headers[num].Value;
                    return true;
                }
            }

            lastValue = null;
            return false;
        }

        /// <summary>
        /// Удаляет заголовок
        /// </summary>
        /// <param name="key"></param>
        public void Remove(string key)
        {
            Headers.RemoveAll((a) => a.Key == key);
        }
    }

    /// <summary>
    /// Заголовок
    /// </summary>
    public class ActivityHeader
    {
        /// <summary>
        /// Значение
        /// </summary>
        public required string Value { get; init; }

        /// <summary>
        /// Ключ
        /// </summary>
        public required string Key { get; init; }
    }
}
