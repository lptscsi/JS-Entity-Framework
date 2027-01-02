using RIAPP.Messaging.Events;

namespace RIAPP.Messaging
{
    /// <summary>
    /// Интрефейс подписки на сообщения
    /// </summary>
    public interface ISubscription : IDisposable
    {
        /// <summary>
        /// Идентификатор подписки
        /// </summary>
        public Guid SubscriptionID { get; }

        /// <summary>
        /// Типы сообщений на которых подписка
        /// </summary>
        public Type[] MessageTypes { get; }

        /// <summary>
        /// Reader для получения сообщений
        /// </summary>
        public IMailboxReader<IMessage> MailboxReader { get; }
    }

}
