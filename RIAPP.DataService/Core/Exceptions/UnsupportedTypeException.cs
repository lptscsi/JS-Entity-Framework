using System;

namespace RIAPP.DataService.Core.Exceptions
{
    /// <summary>Reports an unsupported type mapping.</summary>
    public class UnsupportedTypeException : DomainServiceException
    {
        /// <summary>Initializes the exception with the default message.</summary>
        public UnsupportedTypeException()
        {
        }

        /// <summary>Initializes the exception with a diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        public UnsupportedTypeException(string message)
            : base(message)
        {
        }

        /// <summary>Preserves the underlying failure alongside the diagnostic message.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        /// <param name="innerException">Underlying failure retained for diagnostics.</param>
        public UnsupportedTypeException(string message, Exception innerException)
            : base(message, innerException)
        {
        }
    }
}