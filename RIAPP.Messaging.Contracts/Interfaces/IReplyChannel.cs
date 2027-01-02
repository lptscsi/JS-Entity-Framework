namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс для получения ответов по ошибкам от асинхронных заданий
    /// </summary>
    public interface IReplyChannel
    {
        /// <summary>
        /// Метод для ответа с ошибкой
        /// </summary>
        Task ReplyError(Exception exception);
    }

    /// <summary>
    /// Интерфейс для получения ответов от асинхронных заданий
    /// </summary>
    /// <typeparam name="TReply"></typeparam>
    public interface IReplyChannel<in TReply>: IReplyChannel
    {
        /// <summary>
        /// Метод для ответа
        /// </summary>
        /// <param name="reply"></param>
        Task ReplyResult(TReply reply);
    }
}
