using RIAPP.Messaging.Events;

namespace RIAPP.Messaging
{
    /// <summary>
    /// Методы расширения для агентов
    /// </summary>
    public static class AgentExtensions
    {
        /// <summary>
        /// Создает асинхронный запрос, без ожидания результата
        /// </summary>
        public static Task<Task<TReply>> PostAsk<TMsg, TReply>(
            this IAgentEndpoint agent,
            Func<IReplyChannel<TReply>, TMsg> callback,
            int? timeout = null,
            CancellationToken cancellationToken = default)
            where TMsg : IMessage
        {
            Task Post(TMsg message, CancellationToken token)
            {
                if (agent is IRequestEndpoint endpoint)
                {
                    return endpoint.PostRequestAsync(message, token);
                }

                return agent.Post(message);
            }

            return Request.PostAsync(callback, Post, timeout, cancellationToken);
        }

        /// <summary>
        /// Создает асинхронный запрос с ожиданием результата
        /// </summary>
        public static async Task<TReply> Ask<TMsg, TReply>(
            this IAgentEndpoint agent,
            Func<IReplyChannel<TReply>, TMsg> callback,
            int? timeout = null,
            CancellationToken cancellationToken = default)
            where TMsg : IMessage
        {
            Task<TReply> replyTask = await agent.PostAsk(callback, timeout, cancellationToken)
                .ConfigureAwait(false);
            return await replyTask;
        }
    }
}
