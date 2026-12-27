using RIAPP.DataService.Annotations.Metadata;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using RIAPP.DataService.Utils.Extensions;
using System;
using System.ComponentModel;
using System.Linq;
using System.Reflection;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Describes one argument of a client-callable method.</summary>
    public class ParamMetadata
    {
        /// <summary>Initializes an unbound argument with an unset ordinal.</summary>
        public ParamMetadata()
        {
            name = "";
            dataType = DataType.None;
            ordinal = -1;
            isNullable = false;
            isArray = false;
            dateConversion = DateConversion.None;
        }


        /// <summary>Identifies the argument in client payloads.</summary>
        [Description("Parameter name")]
        public string name { get; set; }


        /// <summary>Specifies the scalar type used to decode the argument.</summary>
        [Description("Parameter type")]
        public DataType dataType { get; set; }


        /// <summary>Indicates whether the argument contains an array of values.</summary>
        [Description("True if parameter is array")]
        public bool isArray { get; set; }


        /// <summary>Indicates whether the argument accepts null.</summary>
        [Description("Parameter position")]
        public bool isNullable { get; set; }


        /// <summary>Selects the time-zone policy for date arguments.</summary>
        [Description("How adjust date timezone between server and client")]
        public DateConversion dateConversion { get; set; }


        /// <summary>Gives the zero-based argument position, or -1 before binding.</summary>
        [Description("Parameter position")]
        public int ordinal { get; set; }

        /// <summary>Retains the CLR parameter type for invocation.</summary>
        internal Type _ParameterType { get; set; }


        /// <summary>Maps a reflected method parameter to client metadata.</summary>
        /// <param name="pinfo">Reflected parameter to describe.</param>
        /// <param name="valueConverter">Converter used to map scalar types.</param>
        /// <returns>The argument descriptor used for conversion.</returns>
        public static ParamMetadata FromParamInfo(ParameterInfo pinfo, IValueConverter valueConverter)
        {
            Type ptype = pinfo.ParameterType;

            if (pinfo.IsOut)
            {
                throw new DomainServiceException("Out parameters are not supported in service methods");
            }

            ParamMetadata paramInfo = new()
            {
                isNullable = ptype.IsNullableType(),
                name = pinfo.Name
            };
            paramInfo.SetParameterType(ptype);
            Type realType = paramInfo.isNullable ? Nullable.GetUnderlyingType(ptype) : ptype;

            IDateConversionData dateConvert = (IDateConversionData)pinfo.GetCustomAttributes(false).FirstOrDefault(a => a is IDateConversionData);

            if (dateConvert != null)
            {
                paramInfo.dateConversion = dateConvert.DateConversion;
            }

            paramInfo.isArray = realType.IsArrayType();
            try
            {
                paramInfo.dataType = valueConverter.DataTypeFromType(realType);
            }
            catch (UnsupportedTypeException)
            {
                paramInfo.dataType = DataType.None;
            }

            return paramInfo;
        }
    }
}