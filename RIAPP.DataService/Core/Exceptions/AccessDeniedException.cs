using System;

namespace RIAPP.DataService.Core.Exceptions
{
    /// <summary>Reports access denied by the service policy.</summary>
    public class AccessDeniedException : DomainServiceException
    {
        /// <summary>Initializes the exception with the default message.</summary>
        public AccessDeniedException()
        {
        }

        /// <summary>Initializes the exception with a diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        public AccessDeniedException(string message)
            : base(message)
        {
        }

        /// <summary>Preserves the underlying failure alongside the diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        /// <param name="innerException">Underlying failure retained for diagnostics.</param>
        public AccessDeniedException(string message, Exception innerException)
            : base(message, innerException)
        {
        }
    }
}