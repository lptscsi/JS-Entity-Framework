using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Types;

namespace RIAPP.DataService.Utils
{
    /// <summary>Checks field values against metadata constraints.</summary>
    public interface IValidationHelper
    {
        /// <summary>Checks the supplied value against configured range bounds.</summary>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="val">Serialized input value.</param>
        void CheckRange(Field fieldInfo, string val);
        /// <summary>Checks string length and pattern constraints.</summary>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="val">Serialized input value.</param>
        void CheckString(Field fieldInfo, string val);
        /// <summary>Validates a serialized field value against its declared constraints.</summary>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="val">Serialized input value.</param>
        void CheckValue(Field fieldInfo, string val);
    }

    /// <summary>Binds field validation to a service type.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IValidationHelper<TService> : IValidationHelper
         where TService : BaseDomainService
    {

    }
}