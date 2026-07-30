#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Ответ на <see cref="InvokeRequest"/>
    /// </summary>
    public class InvokeResponse
    {
        /// <summary>
        /// Результат вызова
        /// </summary>
        public object? result { get; set; }


        /// <summary>
        /// Ошибка вызова (если была)
        /// </summary>
        public ErrorInfo? error { get; set; }
    }
}