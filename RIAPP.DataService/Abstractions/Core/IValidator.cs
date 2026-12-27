using RIAPP.DataService.Core.Types;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core
{
    /// <summary>Validates a model against service-specific business rules.</summary>
    public interface IValidator
    {
        /// <summary>Checks a model with the supplied set of modified fields.</summary>
        /// <param name="model">Model instance to validate.</param>
        /// <param name="modifiedField">Names of fields being checked for changes.</param>
        /// <returns>Validation errors for the model.</returns>
        Task<IEnumerable<ValidationErrorInfo>> ValidateModelAsync(object model, string[] modifiedField);
    }

    /// <summary>Associates a model validator with a particular service.</summary>
    /// <typeparam name="TModel">Model type exposed by the service.</typeparam>
    public interface IValidator<TModel> : IValidator
    {
        /// <summary>Validates the model for the current service.</summary>
        /// <param name="model">Model instance to validate.</param>
        /// <param name="modifiedField">Names of fields being checked for changes.</param>
        /// <returns>The resulting validation errors.</returns>
        Task<IEnumerable<ValidationErrorInfo>> ValidateModelAsync(TModel model, string[] modifiedField);
    }
}