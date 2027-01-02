using RIAPP.Messaging.Events;
using System.Threading.Channels;

namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс реализуемый шиной сообщений
    /// </summary>
    public interface IMessageBus : IDisposable
    {
        /// <summary>
        /// Отправляет сообщение
        /// </summary>
        Task<Guid?> Post(IMessage msg, string routingKey = "*");

        /// <summary>
        /// Подписка на сообщения
        /// </summary>
        ISubscription Subscribe(params Type[] messageTypes);


        /// <summary>
        /// Подписка на получение сообщений
        /// </summary>
        /// <param name="messageTypes"></param>
        /// <param name="boundedCapacity"></param>
        /// <param name="fullMode"></param>
        /// <param name="enablePriority"></param>
        /// <param name="endpointName"></param>
        /// <returns></returns>
        ISubscription Subscribe(
            Type[] messageTypes,
            int? boundedCapacity = null,
            BoundedChannelFullMode fullMode = BoundedChannelFullMode.Wait,
            bool enablePriority = false,
            string endpointName = "");
    }
}
