using System;

namespace RIAPP.DataService.Core.Exceptions
{
    /// <summary>Reports a wrapped failure passed through the service boundary.</summary>
    public class DummyException : DomainServiceException
    {
        /// <summary>Initializes the exception with the default message.</summary>
        public DummyException()
        {
        }

        /// <summary>Initializes the exception with a diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        public DummyException(string message)
            : base(message)
        {
        }

        /// <summary>Preserves the underlying failure alongside the diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        /// <param name="innerException">Underlying failure retained for diagnostics.</param>
        public DummyException(string message, Exception innerException)
            : base(message, innerException)
        {
        }
    }
}