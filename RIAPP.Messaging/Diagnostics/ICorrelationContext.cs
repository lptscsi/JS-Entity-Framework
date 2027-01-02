namespace RIAPP.Messaging.Diagnostics
{
    /// <summary>
    /// Контекст корреляции
    /// </summary>
    public interface ICorrelationContext
    {
        /// <summary>
        /// Уникальный ID контекста
        /// </summary>
        Guid Id { get; }

        /// <summary>
        /// Идентификатор пользователя
        /// </summary>
        Guid? UserId { get; }

        /// <summary>
        /// Дата создания
        /// </summary>
        DateTime CreatedAt { get; }

        /// <summary>
        /// Загололовки для передачи контекста
        /// </summary>
        public ActivityHeaders Headers { get; }

        /// <summary>
        /// Возвращает серализованное представление контекста
        /// </summary>
        /// <returns></returns>
        string ToString();
    }
}
