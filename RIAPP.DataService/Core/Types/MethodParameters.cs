using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Utils;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Параметр метода
    /// </summary>
    public class MethodParameter
    {
        /// <summary>
        /// Имя параметрра
        /// </summary>
        [Description("Parameter name")]
        public string name { get; set; } = "";

        /// <summary>
        /// Значение параметра
        /// </summary>
        [Description("Parameter value as string")]
        public string? value { get; set; } = null;
    }

    /// <summary>
    /// Описание всех параметров метода
    /// </summary>
    public class MethodParameters
    {
        /// <summary>
        /// Параметры метода
        /// </summary>
        public List<MethodParameter> parameters { get; set; } = [];

        /// <summary>
        /// Возвращает значение параметра
        /// </summary>
        /// <param name="name"></param>
        /// <param name="methodDescription"></param>
        /// <param name="dataHelper"></param>
        /// <returns></returns>
        /// <exception cref="DomainServiceException"></exception>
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