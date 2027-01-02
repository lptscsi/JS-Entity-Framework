namespace RIAPP.Messaging.Events
{
    /// <summary>
    /// Интерфейс сообщений, которые могут быть логированы
    /// </summary>
    public interface ILoggableMessage
    {

        /// <summary>
        /// Возвращает информацию об объекте
        /// </summary>
        /// <returns></returns>
        string GetInfo();
    }
}
