using RIAPP.Messaging.Events;

namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс Mailbox для управления отправкой и получением сообщенний
    /// </summary>
    public interface IMailbox : IMailboxWriter<IMessage>, IMailboxReader<IMessage>, IDisposable
    {
        /// <summary>
        /// Токен отмены
        /// </summary>
        CancellationToken CancellationToken { get; }

        /// <summary>
        /// Таск завершения
        /// </summary>
        Task Completion { get; }

        /// <summary>
        /// Текущая длинна очереди
        /// </summary>
        int CurrentQueueLength { get; }

        /// <summary>
        /// Останавивает Mailbox
        /// </summary>
        /// <param name="force"></param>
        void Stop(bool force);
    }
}
