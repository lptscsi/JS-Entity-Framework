namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Запрос на вызов метода (действие) на сервисе данных
    /// </summary>
    public class InvokeRequest : IUseCaseRequest<InvokeResponse>
    {
        /// <summary>
        /// Имя метода
        /// </summary>
        public string methodName { get; set; }

        /// <summary>
        /// Параметры для метода
        /// </summary>
        public MethodParameters paramInfo { get; set; } = new MethodParameters();
    }
}