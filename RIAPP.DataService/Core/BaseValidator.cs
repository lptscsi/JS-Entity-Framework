using RIAPP.DataService.Core.Types;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core
{
    /// <summary>Supplies current and original row state to model validators.</summary>
    /// <typeparam name="T">Requested model type.</typeparam>
    public abstract class BaseValidator<T> : IValidator<T>
        where T : class

    {
        /// <summary>Gets the request in which validation is running.</summary>
        protected RequestContext RequestContext => RequestContext.Current;

        /// <summary>Identifies the pending operation on the current row.</summary>
        public ChangeType ChangeType => RequestContext.CurrentRowInfo.changeType;

        /// <summary>Provides the model as it was before the submitted changes.</summary>
        public T Original => RequestContext.GetOriginal<T>();

        /// <inheritdoc/>
        public Task<IEnumerable<ValidationErrorInfo>> ValidateModelAsync(object model, string[] modifiedField)
        {
            return ValidateModelAsync((T)model, modifiedField);
        }

        /// <inheritdoc/>
        public abstract Task<IEnumerable<ValidationErrorInfo>> ValidateModelAsync(T model, string[] modifiedField);
    }
}