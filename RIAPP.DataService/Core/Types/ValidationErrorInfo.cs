#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Информация об ошибке валидации
    /// </summary>
    public class ValidationErrorInfo
    {
        /// <summary>
        /// Конструктор
        /// </summary>
        public ValidationErrorInfo()
        {
        }

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="message"></param>
        public ValidationErrorInfo(string message)
        {
            this.message = message;
        }

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="fieldName"></param>
        /// <param name="message"></param>
        public ValidationErrorInfo(string fieldName, string message)
        {
            this.fieldName = fieldName;
            this.message = message;
        }

        /// <summary>
        /// Имя поля
        /// </summary>
        public string? fieldName { get; set; }


        public required string message { get; set; }
    }
}