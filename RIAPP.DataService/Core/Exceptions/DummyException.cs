using System;

namespace RIAPP.DataService.Core.Exceptions
{
    /// <summary>
    /// Ошибка - маркер (для выода из стэка)
    /// </summary>
    public class DummyException : DomainServiceException
    {
        public DummyException()
        {
        }

        public DummyException(string message)
            : base(message)
        {
        }

        public DummyException(string message, Exception innerException)
            : base(message, innerException)
        {
        }
    }
}