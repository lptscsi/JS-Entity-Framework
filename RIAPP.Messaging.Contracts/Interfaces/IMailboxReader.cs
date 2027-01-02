namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс Mailbox для получения сообщенний
    /// </summary>
    public interface IMailboxReader<TMsg>
    {
        /// <summary>
        /// Ждет получения сообщения
        /// </summary>
        /// <returns></returns>
        Task<TMsg> Receive();
    }
}
