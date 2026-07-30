#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Изменение значения поля
    /// </summary>
    public class ValueChange
    {
        /// <summary>
        /// Текущее значение поля
        /// </summary>
        public string? val { get; set; }

        /// <summary>
        /// Оригинал значения поля
        /// </summary>
        public string? orig { get; set; }

        /// <summary>
        /// Имя поля
        /// </summary>
        public string fieldName { get; set; } = "";

        /// <summary>
        /// Flags has the type <see cref="ValueFlags"/> 
        /// </summary>
        public int flags { get; set; } = 0;

        /// <summary>
        /// Nested values used for object field
        /// </summary>
        public ValuesList? nested { get; set; }
    }
}