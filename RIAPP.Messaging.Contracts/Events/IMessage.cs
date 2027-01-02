using RIAPP.Messaging.Contracts.Headers;

namespace RIAPP.Messaging.Events
{
    /// <summary>
    /// Базовый интерфейс всех сообщений
    /// </summary>
    public interface IMessage
    {
        /// <summary>
        /// Заголовки сообщения
        /// </summary>
        IHeaders Headers { get; }
    }
}
