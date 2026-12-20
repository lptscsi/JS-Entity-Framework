using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Types;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace RIAPP.DataService.Utils.Extensions
{
    /// <summary>Classifies CLR types for service metadata and result conversion.</summary>
    public static class TypeEx
    {
        /// <summary>Unwraps a generic task result type.</summary>
        /// <param name="type">CLR type to inspect.</param>
        /// <returns>The result type or the original type when no unwrapping applies.</returns>
        public static Type GetTaskResultType(this Type type)
        {
            if (type.IsGenericType && typeof(Task).IsAssignableFrom(type))
            {
                return type.GetGenericArguments().First();
            }

            return type;
        }

        /// <summary>Checks for a nullable value type.</summary>
        /// <param name="type">CLR type to inspect.</param>
        /// <returns>True for a constructed nullable value type.</returns>
        public static bool IsNullableType(this Type type)
        {
            return type.IsGenericType && type.GetGenericTypeDefinition() == typeof(System.Nullable<>);
        }

        /// <summary>Checks whether the service treats a type as an array.</summary>
        /// <param name="type">CLR type to inspect.</param>
        /// <returns>True for arrays other than binary byte arrays.</returns>
        public static bool IsArrayType(this Type type)
        {
            bool isArray = type.IsArray;
            if (isArray)
            {
                return typeof(byte) == type.GetElementType() ? false : true;
            }
            else
            {
                return false;
            }

        }

        private static readonly Dictionary<Type, DataType> typeMap = new()
        {
            { typeof(byte), DataType.Binary },
            { typeof(string), DataType.String },
            { typeof(short), DataType.Integer },
            { typeof(int), DataType.Integer },
            { typeof(long), DataType.Integer },
            { typeof(ushort), DataType.Integer },
            { typeof(uint), DataType.Integer },
            { typeof(ulong), DataType.Integer },
            { typeof(decimal), DataType.Decimal },
            { typeof(double), DataType.Float },
            { typeof(float), DataType.Float },
            { typeof(DateTime), DataType.DateTime },
            { typeof(DateTimeOffset), DataType.DateTime },
            { typeof(TimeSpan), DataType.Time },
            { typeof(bool), DataType.Bool },
            { typeof(Guid), DataType.Guid }
        };

        /// <summary>Maps a supported CLR type to the service type system.</summary>
        /// <param name="type">CLR type to inspect.</param>
        /// <returns>The scalar metadata type.</returns>
        public static DataType GetDataType(this Type type)
        {
            bool isArray = type.IsArray;
            if (isArray)
            {
                type = type.GetElementType();
            }

            bool isNullable = type.IsNullableType();
            Type realType = (!isNullable) ? type : Nullable.GetUnderlyingType(type);

            if (typeMap.TryGetValue(realType, out DataType dataType))
            {
                if (dataType == DataType.Binary && !isArray)
                {
                    dataType = DataType.Integer;
                }

                return dataType;
            }
            else
            {
                throw new UnsupportedTypeException($"Unsupported type {type.FullName}");
            }
        }
    }
}