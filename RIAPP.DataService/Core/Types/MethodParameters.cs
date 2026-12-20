using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Utils;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Carries one named argument in a client request.</summary>
    public class MethodParameter
    {
        /// <summary>Matches the argument to a declared parameter.</summary>
        [Description("Parameter name")]
        public string name { get; set; } = "";

        /// <summary>Contains the serialized argument.</summary>
        [Description("Parameter value as string")]
        public string? value { get; set; } = null;
    }

    /// <summary>Holds arguments supplied to a query or invocation.</summary>
    public class MethodParameters
    {
        /// <summary>Lists the named arguments sent by the client.</summary>
        public List<MethodParameter> parameters { get; set; } = [];

        /// <summary>Resolves and decodes a named argument.</summary>
        /// <param name="name">Name of the requested argument.</param>
        /// <param name="methodDescription">Signature declaring the parameter.</param>
        /// <param name="dataHelper">Field and argument conversion service.</param>
        /// <returns>The converted value or null for a missing argument.</returns>
        public object? GetValue(string name, MethodDescription methodDescription, IDataHelper dataHelper)
        {
            MethodParameter? par = parameters
                .Where(p => p.name == name)
                .FirstOrDefault();

            if (par == null)
            {
                return null;
            }

            ParamMetadata? paraminfo = methodDescription
                .parameters
                .Where(p => p.name == name)
                .FirstOrDefault() ??
                throw new DomainServiceException(string.Format("Method: {0} has no parameter with a name: {1}",
                    methodDescription.methodName, name));

            return dataHelper.ParseParameter(
                paraminfo.GetParameterType(), 
                paraminfo, 
                paraminfo.isArray,
                par.value);
        }
    }
}