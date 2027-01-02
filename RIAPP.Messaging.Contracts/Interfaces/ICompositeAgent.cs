namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс составного агента (состоящего из координатора и экзекютора)
    /// </summary>
    public interface ICompositeAgent : IAgentEndpoint, IAsyncDisposable, IDisposable
    {
        /// <summary>
        /// Имя агента
        /// </summary>
        public string AgentName { get; }

        /// <summary>
        /// Возвращает true если агент активен
        /// </summary>
        public bool IsRunning { get; }

        /// <summary>
        /// Запускает агент
        /// </summary>
        Task Start();

        /// <summary>
        /// Останавливает агент
        /// </summary>
        Task Stop();
    }
}
