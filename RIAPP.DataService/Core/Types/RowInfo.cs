using System.Text.Json.Serialization;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Информация об отдельной записи
    /// </summary>
    public class RowInfo
    {
        /// <summary>
        /// Значения полей
        /// </summary>
        public ValuesList values { get; set; } = [];

        [JsonConverter(typeof(JsonStringEnumConverter))]
        public ChangeType changeType { get; set; } = ChangeType.None;

        /// <summary>
        /// Уникальный ключ - (primary key values concantenated by ;)
        /// </summary>
        public string? serverKey { get; set; } = null;

        /// <summary>
        /// Уникальный ключ для клиентской стороны
        /// (нужен пока произошла вставка на сервере и не сгенерировался реальный ключ)
        /// </summary>
        public string clientKey { get; set; } = "";

        /// <summary>
        /// Ошибка если есть
        /// </summary>
        public string? error { get; set; }

        /// <summary>
        /// Ошибки валидации
        /// </summary>
        public ValidationErrorInfo[]? invalid { get; set; } = null;

#pragma warning disable IDE1006 // Naming Styles
        internal DbSetInfo? _dbSetInfo { get; set; } = null;
#pragma warning restore IDE1006 // Naming Styles

#pragma warning disable IDE1006 // Naming Styles
        internal EntityChangeState? _changeState { get; set; } = null;
#pragma warning restore IDE1006 // Naming Styles
    }
}