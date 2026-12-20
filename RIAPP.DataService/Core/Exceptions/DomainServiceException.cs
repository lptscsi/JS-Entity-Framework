using System;

namespace RIAPP.DataService.Core.Exceptions
{
    /// <summary>Reports a domain service failure.</summary>
    public class DomainServiceException : Exception
    {
        /// <summary>Initializes the exception with the default message.</summary>
        public DomainServiceException()
        {
        }

        /// <summary>Initializes the exception with a diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        public DomainServiceException(string message)
            : base(message)
        {
        }

        /// <summary>Preserves the underlying failure alongside the diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        /// <param name="innerException">Underlying failure retained for diagnostics.</param>
        public DomainServiceException(string message, Exception innerException)
            : base(message, innerException)
        {
        }
    }
}