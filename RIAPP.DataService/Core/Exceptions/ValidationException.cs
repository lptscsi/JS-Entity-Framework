using System;

namespace RIAPP.DataService.Core.Exceptions
{
    /// <summary>Reports a failed validation rule.</summary>
    public class ValidationException : DomainServiceException
    {
        /// <summary>Initializes the exception with the default message.</summary>
        public ValidationException()
        {
        }

        /// <summary>Initializes the exception with a diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        public ValidationException(string message)
            : base(message)
        {
        }

        /// <summary>Preserves the underlying failure alongside the diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        /// <param name="innerException">Underlying failure retained for diagnostics.</param>
        public ValidationException(string message, Exception innerException)
            : base(message, innerException)
        {
        }
    }
}