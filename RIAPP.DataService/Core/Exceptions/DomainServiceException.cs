using System;

namespace RIAPP.DataService.Core.Exceptions
{
    /// <summary>
    /// Ошибка при выполнении методов сервиса
    /// </summary>
    public class DomainServiceException : Exception
    {
        public DomainServiceException()
        {
        }

        public DomainServiceException(string message)
            : base(message)
        {
        }

        public DomainServiceException(string message, Exception innerException)
            : base(message, innerException)
        {
        }
    }
}