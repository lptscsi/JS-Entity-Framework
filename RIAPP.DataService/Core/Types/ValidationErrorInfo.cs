#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Describes a model or field validation failure.</summary>
    public class ValidationErrorInfo
    {
        /// <summary>Creates an error with the default validation message.</summary>
        public ValidationErrorInfo()
        {
        }

        /// <summary>Creates a model-level validation error.</summary>
        /// <param name="message">Diagnostic message describing the failure.</param>
        public ValidationErrorInfo(string message)
        {
            this.message = message;
        }

        /// <summary>Associates a validation message with one field.</summary>
        /// <param name="fieldName">Name of the field that failed validation.</param>
        /// <param name="message">Diagnostic message describing the failure.</param>
        public ValidationErrorInfo(string fieldName, string message)
        {
            this.fieldName = fieldName;
            this.message = message;
        }

        /// <summary>Identifies the affected field when the failure is field-specific.</summary>
        public string? fieldName { get; set; }


        /// <summary>Explains why validation failed.</summary>
        public string message { get; set; } = "Validation error";
    }
}