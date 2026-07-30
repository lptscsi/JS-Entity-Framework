#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Ответ на <see cref="RefreshRequest"/>
    /// </summary>
    public class RefreshResponse
    {
        /// <summary>
        /// Имя набора данных
        /// </summary>
        public required string dbSetName { get; set; }

        /// <summary>
        /// Обновленная запись
        /// </summary>
        public required RowInfo rowInfo { get; set; }

        /// <summary>
        /// Ошибка (если есть)
        /// </summary>
        public ErrorInfo? error { get; set; }
    }
}