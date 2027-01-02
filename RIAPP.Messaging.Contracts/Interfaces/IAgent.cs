namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс реализуемый агентами
    /// </summary>
    public interface IAgent : IAgentErrors, IAgentEndpoint, IDisposable
    {
        /// <summary>
        /// Возвращает true если агент выполняется
        /// </summary>
        bool IsRunning { get; }

        /// <summary>
        /// Вызывает остановку работы агента
        /// </summary>
        /// <param name="force"></param>
        /// <param name="timeout"></param>
        /// <returns></returns>
        Task Stop(bool force = false, TimeSpan? timeout = null);
    }
}
