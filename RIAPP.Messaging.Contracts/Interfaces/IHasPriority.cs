namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс приоритета сообщения
    /// </summary>
    public interface IHasPriority
    {
        /// <summary>
        /// Приоритет
        /// </summary>
        int Priority { get; }

        /// <summary>
        /// Время
        /// </summary>
        long SeqNum { get; }
    }
}
