using RIAPP.Messaging.Events;

namespace RIAPP.Messaging
{
    /// <summary>
    /// Класс расширения для  IMessageBus
    /// </summary>
    public static class MessageBusExtensions
    {
        /// <summary>
        /// Создает асинхронный запрос с без ожидания результата
        /// </summary>
        public static Task<Task<TReply>> PostAsk<TMsg, TReply>(
            this IMessageBus messageBus,
            Func<IReplyChannel<TReply>, TMsg> callback,
            int? timeout = null,
            CancellationToken cancellationToken = default)
            where TMsg : ICommand
        {
            async Task Post(TMsg message, CancellationToken token)
            {
                if (messageBus is IRequestEndpoint endpoint)
                {
                    await endpoint.PostRequestAsync(message, token).ConfigureAwait(false);
                    return;
                }

                if (await messageBus.Post(message).ConfigureAwait(false) == null)
                    throw new InvalidOperationException($"No subscriber accepted {message.GetType().Name}.");
            }

            return Request.PostAsync(callback, Post, timeout, cancellationToken);
        }

        /// <summary>
        /// Создает асинхронный запрос с ожиданием результата
        /// </summary>
        public static async Task<TReply> Ask<TMsg, TReply>(
            this IMessageBus messageBus,
            Func<IReplyChannel<TReply>, TMsg> callback,
            int? timeout = null,
            CancellationToken cancellationToken = default)
            where TMsg : ICommand
        {
            Task<TReply> replyTask = await PostAsk<TMsg, TReply>(messageBus, callback, timeout, cancellationToken).ConfigureAwait(false);
            return await replyTask;
        }
    }
}
