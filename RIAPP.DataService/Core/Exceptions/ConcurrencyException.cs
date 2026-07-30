using System;

namespace RIAPP.DataService.Core.Exceptions
{
    /// <summary>
    /// Ошибка парралельного изменения
    /// </summary>
    public class ConcurrencyException : DomainServiceException
    {
        public ConcurrencyException()
        {
        }

        public ConcurrencyException(string message)
            : base(message)
        {
        }

        public ConcurrencyException(string message, Exception innerException)
            : base(message, innerException)
        {
        }
    }
}