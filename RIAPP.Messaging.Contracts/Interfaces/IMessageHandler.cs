namespace RIAPP.Messaging
{
    /// <summary>
    /// Интерфейс реализуемый хэндлером обработки сообщений
    /// </summary>
    /// <typeparam name="TMsg"></typeparam>
    public interface IMessageHandler<TMsg>
    {
        /// <summary>
        /// Выполняется при запуске хэндлера
        /// </summary>
        void OnStart();

        /// <summary>
        /// Вызывается при получении сообщения
        /// </summary>
        /// <param name="message"></param>
        /// <param name="cancellationToken"></param>
        /// <returns></returns>
        Task Handle(TMsg message, CancellationToken cancellationToken);

        /// <summary>
        /// Выполняется при остановке хэндлера
        /// </summary>
        void OnStop();
    }
}
