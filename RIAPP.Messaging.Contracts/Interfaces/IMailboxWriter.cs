namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс Mailbox дляо отправки сообщенний
    /// </summary>
    public interface IMailboxWriter<in TMsg>
    {
        /// <summary>
        /// Отправляет сообщение
        /// </summary>
        /// <param name="msg"></param>
        /// <returns></returns>
        ValueTask<Guid> Post(TMsg msg);
    }
}
