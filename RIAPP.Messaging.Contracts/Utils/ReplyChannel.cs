namespace RIAPP.Messaging
{
    /// <summary>
    /// Класс для получения ответов от асинхронных заданий
    /// </summary>
    /// <typeparam name="TReply"></typeparam>
    class ReplyChannel<TReply> : IReplyChannel<TReply>
    {
        private readonly Action<TReply> _replyResultFunc;
        private readonly Action<Exception>? _replyErrorFunc;

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="onResultFunc"></param>
        /// <param name="onErrorFunc"></param>
        internal ReplyChannel(Action<TReply> onResultFunc, Action<Exception>? onErrorFunc = null)
        {
            _replyResultFunc = onResultFunc;
            _replyErrorFunc = onErrorFunc;
        }

        public Task ReplyResult(TReply reply)
        {
            _replyResultFunc(reply);
            return Task.CompletedTask;
        }

        public Task ReplyError(Exception exception)
        {
            _replyErrorFunc?.Invoke(exception);
            return Task.CompletedTask;
        }
    }
}
