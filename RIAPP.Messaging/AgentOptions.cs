namespace RIAPP.Messaging
{
    /// <summary>
    /// Опции инициализации агента
    /// </summary>
    public record AgentOptions : IAgentOptions
    {
        public static readonly AgentOptions Default = new AgentOptions();

        /// <summary>
        /// Конструктор
        /// </summary>
        public AgentOptions()
        {
            TaskScheduler = TaskScheduler.Default;
            TaskCreationOptions = TaskCreationOptions.None;
            BoundedCapacity = null;
        }

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="agentOptions"></param>
        public AgentOptions(AgentOptions agentOptions)
        {
            this.TaskScheduler = agentOptions.TaskScheduler;
            this.TaskCreationOptions = agentOptions.TaskCreationOptions;
            this.BoundedCapacity = agentOptions.BoundedCapacity;
        }

        /// <summary>
        /// Приоритизированная или обычная очередь
        /// </summary>
        public bool IsPriorityEnabled { get; init; }

        /// <summary>
        /// Ограничение на размер входящей очереди
        /// </summary>
        public int? BoundedCapacity { get; init; }

        /// <summary>
        /// Токен отмены <see cref="CancellationToken"/>
        /// </summary>
        public CancellationToken CancellationToken { get; init; }

        /// <summary>
        /// Шедьюлер <see cref="TaskScheduler"/>
        /// </summary>
        public TaskScheduler TaskScheduler { get; init; }

        /// <summary>
        /// Опции создания <see cref="Task"/>
        /// </summary>
        public TaskCreationOptions TaskCreationOptions { get; init; }
    }
}
