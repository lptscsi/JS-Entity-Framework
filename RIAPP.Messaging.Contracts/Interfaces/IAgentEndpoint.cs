using RIAPP.Messaging.Events;

namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс реализуемый агентами для отправки ему команд
    /// </summary>
    public interface IAgentEndpoint
    {
        /// <summary>
        /// Отправляет команду агенту
        /// </summary>
        Task Post(IMessage message);
    }
}
