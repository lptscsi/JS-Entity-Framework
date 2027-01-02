namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс для сообщений имеющих идентификатор корреляции
    /// </summary>
    public interface IHasCorrelationId
    {
        /// <summary>
        /// Идентификатор корреляции
        /// </summary>
        Guid CorrelationId { get; }
    }
}
