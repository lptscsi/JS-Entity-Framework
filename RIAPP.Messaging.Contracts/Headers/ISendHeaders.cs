namespace RIAPP.Messaging.Contracts.Headers
{
    /// <summary>
    /// Интерфейс установки заголовков сообщений
    /// </summary>
    public interface ISendHeaders : IHeaders
    {
        /// <summary>
        /// Устанавливает заголовок сообщения
        /// </summary>
        /// <param name="key"></param>
        /// <param name="value"></param>
        void Set(string key, string value);
    }
}
