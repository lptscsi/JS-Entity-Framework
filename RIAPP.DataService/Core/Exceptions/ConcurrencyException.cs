using System;

namespace RIAPP.DataService.Core.Exceptions
{
    /// <summary>Reports a conflict with a concurrent update or deletion.</summary>
    public class ConcurrencyException : DomainServiceException
    {
        /// <summary>Initializes the exception with the default message.</summary>
        public ConcurrencyException()
        {
        }

        /// <summary>Initializes the exception with a diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        public ConcurrencyException(string message)
            : base(message)
        {
        }

        /// <summary>Preserves the underlying failure alongside the diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        /// <param name="innerException">Underlying failure retained for diagnostics.</param>
        public ConcurrencyException(string message, Exception innerException)
            : base(message, innerException)
        {
        }
    }
}