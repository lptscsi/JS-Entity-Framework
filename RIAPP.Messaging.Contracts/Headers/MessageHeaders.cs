namespace RIAPP.Messaging.Contracts.Headers
{
    public class MessageHeaders : IHeaders, ISendHeaders
    {
        #region вложенные структуры
        /// <summary>
        /// Заголовок
        /// </summary>
        public sealed class Header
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

        #endregion

        #region Частные свойства и методы

        /// <summary>
        /// Список заголовков
        /// </summary>
        // Readers keep a stable snapshot even when a message is forwarded.
        private Header[] _headers = [];

        /// <summary>
        /// Пробует получить последний добавленный заголовок
        /// </summary>
        /// <param name="key"></param>
        /// <param name="lastValue"></param>
        /// <returns></returns>
        private bool TryGetLastValue(string key, out string? lastValue)
        {
            var snapshot = Volatile.Read(ref _headers);
            for (int i = snapshot.Length - 1; i >= 0; i--)
            {
                if (snapshot[i].Key == key)
                {
                    lastValue = snapshot[i].Value;
                    return true;
                }
            }

            lastValue = null;
            return false;
        }

        #endregion

        /// <summary>
        /// Возвращает кол-во заголовков
        /// </summary>
        public int Count => Volatile.Read(ref _headers).Length;

        /// <summary>
        /// Возвращает все заголовки
        /// </summary>
        /// <returns></returns>
        public IEnumerable<KeyValuePair<string, string>> GetAll()
        {
            return Volatile.Read(ref _headers).Select(x => new KeyValuePair<string, string>(x.Key, x.Value));
        }

        /// <summary>
        /// Возвращает заголовок по имени
        /// </summary>
        /// <param name="key"></param>
        /// <returns></returns>
        public string? GetValue(string key)
        {
            if (TryGetLastValue(key, out var lastHeader))
            {
                return lastHeader;
            }

            return null;
        }

        /// <summary>
        /// Устанавливает заголовок
        /// </summary>
        /// <param name="key"></param>
        /// <param name="value"></param>
        public void Set(string key, string value)
        {
            var header = new Header { Key = key, Value = value };
            Header[] snapshot;
            do
            {
                snapshot = Volatile.Read(ref _headers);
            }
            while (Interlocked.CompareExchange(ref _headers, [.. snapshot, header], snapshot) != snapshot);
        }
    }
}
