namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс опций для создания агента
    /// </summary>
    public interface IAgentOptions
    {
        int? BoundedCapacity { get; }
        CancellationToken CancellationToken { get; }
        bool IsPriorityEnabled { get; init; }
        TaskCreationOptions TaskCreationOptions { get; }
        TaskScheduler TaskScheduler { get; }
    }
}
