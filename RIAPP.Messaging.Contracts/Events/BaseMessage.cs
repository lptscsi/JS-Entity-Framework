using RIAPP.Messaging.Contracts.Headers;
using RIAPP.Messaging.Events;
using RIAPP.Messaging.Utils;

namespace RIAPP.Messaging.Contracts.Events
{
    /// <summary>
    /// Базовый тип сообщения
    /// </summary>
    /// <remarks>
    /// Конструктор
    /// </remarks>
    /// <param name="priority"></param>
    public class BaseMessage(int priority) : IMessage, IHasPriority
    {
        private readonly MessageHeaders _headers = new();

        /// <summary>
        /// Коструктор
        /// </summary>
        public BaseMessage()
            : this(0)
        {
        }

        /// <summary>
        /// Заголовки сообщения
        /// </summary>
        public IHeaders Headers => _headers;


        /// <summary>
        /// Приоритет
        /// </summary>
        public int Priority { get; init; } = priority;

        /// <summary>
        /// Номер сообщения
        /// </summary>
        public long SeqNum { get; init; } = SequenceGenerator.Next();
    }
}
