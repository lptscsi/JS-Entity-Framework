using System;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Associates client parameter metadata with CLR types.</summary>
    public static class ParamMetadataEx
    {
        /// <summary>Gets the type used to decode this argument.</summary>
        /// <param name="param">Method parameter metadata.</param>
        /// <returns>The CLR parameter type.</returns>
        public static Type GetParameterType(this ParamMetadata param)
        {
            return param._ParameterType;
        }

        /// <summary>Records the reflected parameter type for argument binding.</summary>
        /// <param name="param">Method parameter metadata.</param>
        /// <param name="type">CLR type to inspect.</param>
        public static void SetParameterType(this ParamMetadata param, Type type)
        {
            param._ParameterType = type;
        }
    }
}