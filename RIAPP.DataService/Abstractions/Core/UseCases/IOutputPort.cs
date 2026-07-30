namespace RIAPP.DataService.Core
{
    /// <summary>
    /// Интерфейс для обработки исходящих данных
    /// </summary>
    /// <typeparam name="TUseCaseResponse"></typeparam>
    public interface IOutputPort<in TUseCaseResponse>
    {
        /// <summary>
        /// Обработчик ответа
        /// </summary>
        /// <param name="response"></param>
        void Handle(TUseCaseResponse response);
    }
}
