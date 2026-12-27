using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System.Collections.Generic;
using System.ComponentModel;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Describes the client signature of an exposed method.</summary>
    /// <param name="data">Reflected operation descriptor.</param>
    public class MethodDescription(MethodInfoData data)
    {
        /// <summary>Identifies the method in client requests.</summary>
        public string methodName => _methodData.MethodInfo.Name;


        /// <summary>Lists parameter definitions in argument order.</summary>
        public List<ParamMetadata> parameters { get; set; } = [];


        /// <summary>Indicates whether the operation supplies a result.</summary>
        [Description("Is it returns or not result from method's invocation")]
        public bool methodResult
        {
            get
            {
                System.Type returnType = _methodData.MethodInfo.ReturnType;
                bool isVoid = returnType == typeof(void) || returnType == typeof(Task);
                return !isVoid;
            }
        }


        /// <summary>Indicates whether the method reads rows from a set.</summary>
        [Description("Is it a Query method")]
        public bool isQuery => _methodData.MethodType == MethodType.Query;


        /// <summary>Retains the reflected operation used for server dispatch.</summary>
        internal MethodInfoData _methodData { get; } = data;

        /// <summary>Builds a client signature from a reflected handler.</summary>
        /// <param name="data">Reflected operation descriptor.</param>
        /// <param name="valueConverter">Converter used to map scalar types.</param>
        /// <returns>The method and its ordered parameter descriptors.</returns>
        public static MethodDescription FromMethodInfo(MethodInfoData data, IValueConverter valueConverter)
        {
            MethodDescription methDescription = new(data);
            //else Result is Converted to JSON
            System.Reflection.ParameterInfo[] paramsInfo = data.MethodInfo.GetParameters();
            for (int i = 0; i < paramsInfo.Length; ++i)
            {
                ParamMetadata param = ParamMetadata.FromParamInfo(paramsInfo[i], valueConverter);
                param.ordinal = i;
                methDescription.parameters.Add(param);
            }
            return methDescription;
        }
    }
}