using System;

namespace RIAPP.DataService.Core.Exceptions
{
    /// <summary>
    /// Ошибка валидации данных
    /// </summary>
    public class ValidationException : DomainServiceException
    {
        public ValidationException()
        {
        }

        public ValidationException(string message)
            : base(message)
        {
        }

        public ValidationException(string message, Exception innerException)
            : base(message, innerException)
        {
        }
    }
}