using RIAPP.Messaging.Events;

namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс реализуемый агентами для управления ими
    /// </summary>
    public interface IAgentWorker : IAgent
    {
        /// <summary>
        /// Сообщает о произошедшей ошибке
        /// </summary>
        /// <param name="ex"></param>
        void ReportError(Exception ex);

        /// <summary>
        /// Ожидает получения очередного сообщения
        /// </summary>
        /// <returns></returns>
        Task<IMessage> Receive();
    }
}
