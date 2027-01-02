namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс для ответов об ошибке
    /// </summary>
    public interface IHasReplyChannel
    {
        /// <summary>
        /// Channel для ответа
        /// </summary>
        IReplyChannel GetReplyChannel();
    }

    /// <summary>
    /// Интерфейс для ответов обработку сообщения
    /// </summary>
    /// <typeparam name="T"></typeparam>
    public interface IHasReplyChannel<in T>: IHasReplyChannel
    {
        /// <summary>
        /// Channel для ответа
        /// </summary>
        IReplyChannel<T> ReplyChannel { get; }
    }
}
