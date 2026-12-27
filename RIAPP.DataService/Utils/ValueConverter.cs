using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Resources;
using RIAPP.DataService.Utils.Extensions;
using System;
using System.Collections.Generic;
using System.Globalization;

namespace RIAPP.DataService.Utils
{
    /// <summary>Implements scalar conversion for service fields and method arguments.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class ValueConverter<TService> : IValueConverter<TService>
        where TService : BaseDomainService
    {
        private readonly ISerializer serializer;
        private readonly Dictionary<Type, Func<object, Field, string>> convertMap;

        /// <summary>Initializes the conversion table and payload serializer.</summary>
        /// <param name="serializer">Serializer used for client payloads.</param>
        public ValueConverter(ISerializer serializer)
        {
            this.serializer = serializer ?? throw new ArgumentNullException(nameof(serializer), ErrorStrings.ERR_NO_SERIALIZER);

            convertMap = new Dictionary<Type, Func<object, Field, string>>
            {
                { typeof(Guid), (value, fieldInfo) =>  GuidToString(value) },
                { typeof(DateTime), (value, fieldInfo) =>  DateToString(value, fieldInfo.dateConversion) },
                { typeof(TimeSpan), (value, fieldInfo) =>  TimeToString(value, fieldInfo.dateConversion) },
                { typeof(DateTimeOffset), (value, fieldInfo) =>  DateOffsetToString(value, fieldInfo.dateConversion) },
                { typeof(bool), (value, fieldInfo) =>  BoolToString(value) },
                { typeof(byte[]), (value, fieldInfo) =>  BinaryToString(value) }
            };
        }

        /// <inheritdoc/>
        public virtual object DeserializeField(Field fieldInfo, string value)
        {
            Type propType = TypeFromDataType(fieldInfo.dataType);

            return DeserializeValue(propType, fieldInfo.dataType, fieldInfo.dateConversion, value);
        }

        /// <inheritdoc/>
        public virtual object DeserializeField(Type propType, Field fieldInfo, string value)
        {
            Type enumType = Nullable.GetUnderlyingType(propType) ?? propType;
            if (fieldInfo.dataType == DataType.String && enumType.IsEnum)
            {
                if (value == null && fieldInfo.isNullable && enumType != propType)
                {
                    return null;
                }

                // Only declared names are valid, including aliases and explicitly named flag combinations.
                if (value == null || !Enum.IsDefined(enumType, value))
                {
                    throw new FormatException($"Invalid {enumType.Name} name for field '{fieldInfo.fieldName}'.");
                }

                return Enum.Parse(enumType, value);
            }

            return DeserializeValue(propType, fieldInfo.dataType, fieldInfo.dateConversion, value);
        }

        /// <inheritdoc/>
        public virtual object DeserializeValue(Type propType, DataType dataType, DateConversion dateConversion,
            string value)
        {
            object result;
            bool IsNullable = propType.IsNullableType();
            Type propMainType = (!IsNullable) ? propType : Nullable.GetUnderlyingType(propType);

            switch (dataType)
            {
                case DataType.Bool:
                    result = ConvertToBool(value, IsNullable);
                    break;
                case DataType.DateTime:
                case DataType.Date:
                case DataType.Time:
                    result = ConvertToDate(value, IsNullable, dateConversion);
                    if (result != null)
                    {
                        if (propMainType == typeof(DateTimeOffset))
                        {
                            result = new DateTimeOffset((DateTime)result);
                        }
                        else if (propMainType == typeof(TimeSpan))
                        {
                            result = ((DateTime)result).TimeOfDay;
                        }
                    }
                    break;
                case DataType.Guid:
                    result = ConvertToGuid(value, IsNullable);
                    break;
                case DataType.Integer:
                case DataType.Decimal:
                case DataType.Float:
                    result = ConvertToNumber(value, IsNullable, propType, propMainType);
                    break;
                case DataType.Binary:
                    result = ConvertToBinary(value, propType);
                    break;
                case DataType.String:
                    result = ConvertToString(value, propType);
                    break;
                case DataType.None:
                    result = (propType == typeof(string)) ? value : ConvertTo(value, propType, propMainType);
                    break;
                default:
                    throw new Exception(string.Format(ErrorStrings.ERR_VAL_DATATYPE_INVALID, dataType));
            }

            return result;
        }



        /// <inheritdoc/>
        public virtual string SerializeField(Type propType, Field fieldInfo, object value)
        {
            if (value == null)
            {
                return null;
            }

            bool isNullable = propType.IsNullableType();
            Type mainType = (!isNullable) ? propType : Nullable.GetUnderlyingType(propType);

            if (convertMap.TryGetValue(mainType, out Func<object, Field, string> converter))
            {
                return converter(value, fieldInfo);
            }
            else if (mainType.IsEnum)
            {
                if (fieldInfo.dataType == DataType.String)
                {
                    return Enum.GetName(mainType, value)
                        ?? throw new FormatException($"Undefined {mainType.Name} value for field '{fieldInfo.fieldName}'.");
                }

                var val = Convert.ChangeType(value, Enum.GetUnderlyingType(mainType), CultureInfo.InvariantCulture);
                return (string)Convert.ChangeType(val, typeof(string), CultureInfo.InvariantCulture);
            }
            else if (mainType.IsValueType)
            {
                return (string)Convert.ChangeType(value, typeof(string), CultureInfo.InvariantCulture);
            }
            else
            {
                return value.ToString();
            }
        }

        /// <inheritdoc/>
        public virtual DataType DataTypeFromType(Type type)
        {
            return type.GetDataType();
        }

        /// <inheritdoc/>
        public virtual Type TypeFromDataType(DataType dataType)
        {
            return dataType switch
            {
                DataType.Bool => typeof(bool),
                DataType.DateTime => typeof(DateTime),
                DataType.Date => typeof(DateTime),
                DataType.Time => typeof(TimeSpan),
                DataType.Guid => typeof(Guid),
                DataType.Integer => typeof(int),
                DataType.Decimal => typeof(decimal),
                DataType.Float => typeof(double),
                DataType.Binary => typeof(byte[]),
                DataType.String => typeof(string),
                DataType.None => typeof(String),
                _ => typeof(String),
            };
        }

        /*
        protected object CreateGenericInstance(Type propType, Type propMainType, object[] constructorArgs)
        {
            var typeToConstruct = propType.GetGenericTypeDefinition();
            Type[] argsType = { propMainType };
            var concreteType = typeToConstruct.MakeGenericType(argsType);
            var val = Activator.CreateInstance(concreteType, constructorArgs);
            return val;
        }
        */

        /// <summary>Parses a Boolean wire value.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="IsNullableType">Whether the declared type accepts null.</param>
        /// <returns>The converted Boolean or null.</returns>
        protected virtual object ConvertToBool(string value, bool IsNullableType)
        {
            return value == null ? (bool?)null : bool.Parse(value);
        }

        /// <summary>Parses a date using the selected time-zone policy.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="IsNullableType">Whether the declared type accepts null.</param>
        /// <param name="dateConversion">Policy for converting dates across time zones.</param>
        /// <returns>The converted date or null.</returns>
        protected virtual object ConvertToDate(string value, bool IsNullableType, DateConversion dateConversion)
        {
            return value == null ? (DateTime?)null : DateTimeHelper.ParseDateTime(value, dateConversion);
        }

        /// <summary>Parses a globally unique identifier.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="IsNullableType">Whether the declared type accepts null.</param>
        /// <returns>The converted identifier or null.</returns>
        protected virtual object ConvertToGuid(string value, bool IsNullableType)
        {
            return value == null ? (Guid?)null : new Guid(value);
        }

        /// <summary>Converts a number or enumeration using invariant culture.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="IsNullableType">Whether the declared type accepts null.</param>
        /// <param name="propType">Declared CLR property type.</param>
        /// <param name="propMainType">Underlying property type after unwrapping nullable types.</param>
        /// <returns>The converted value or null.</returns>
        protected virtual object ConvertToNumber(string value, bool IsNullableType, Type propType, Type propMainType)
        {
            if (value == null)
            {
                return null;
            }

            if (propMainType.IsEnum)
            {
                object enumVal = Convert.ChangeType(value, propMainType.GetEnumUnderlyingType(), CultureInfo.InvariantCulture);
                return enumVal;
            }
            else
            {
                return Convert.ChangeType(value, propMainType, CultureInfo.InvariantCulture);
            }

            // commented, because no need to create nullable type here - on boxing it turns into ordinary value anyway
            // return (IsNullableType)? CreateGenericInstance(propType, propMainType, new[] { typedVal }): typedVal;
        }

        /// <summary>Decodes a byte-list representation for a binary property.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="propType">Declared CLR property type.</param>
        /// <returns>The decoded bytes or null.</returns>
        protected virtual object ConvertToBinary(string value, Type propType)
        {
            if (value == null)
            {
                return null;
            }

            if (propType != typeof(byte[]))
            {
                throw new Exception(string.Format(ErrorStrings.ERR_VAL_DATATYPE_INVALID, propType.FullName));
            }

            return value.ConvertToBinary();
        }

        /// <summary>Checks that a text value targets a string property.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="propType">Declared CLR property type.</param>
        /// <returns>The original text or null.</returns>
        protected virtual object ConvertToString(string value, Type propType)
        {
            if (value == null)
            {
                return null;
            }

            return propType == typeof(string) ? value : throw new Exception(string.Format(ErrorStrings.ERR_VAL_DATATYPE_INVALID, propType.FullName));
        }

        /// <summary>Converts a scalar to its underlying CLR type.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="propType">Declared CLR property type.</param>
        /// <param name="propMainType">Underlying property type after unwrapping nullable types.</param>
        /// <returns>The converted value or null.</returns>
        protected virtual object ConvertTo(string value, Type propType, Type propMainType)
        {
            if (value == null)
            {
                return null;
            }

            object typedVal;

            if (!propMainType.IsValueType)
            {
                typedVal = serializer.DeSerialize(value, propMainType);
            }
            else
            {
                try
                {
                    typedVal = Convert.ChangeType(value, propMainType, CultureInfo.InvariantCulture);
                }
                catch (InvalidCastException)
                {
                    typedVal = serializer.DeSerialize(value, propMainType);
                }
            }

            return typedVal;

            // commented, because no need to create nullable type here - on boxing it turns into ordinary value anyway
            // return IsNullableType ? CreateGenericInstance(propType, propMainType, new[] { typedVal }) : typedVal;
        }

        /// <summary>Formats an identifier for the wire protocol.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <returns>The identifier text or null.</returns>
        protected virtual string GuidToString(object value)
        {
            return (value == null) ? null : value.ToString();
        }

        /// <summary>Formats an offset timestamp according to the field policy.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="dateConversion">Policy for converting dates across time zones.</param>
        /// <returns>The timestamp text or null.</returns>
        protected virtual string DateOffsetToString(object value, DateConversion dateConversion)
        {
            return (value == null) ? null : DateTimeHelper.DateOffsetToString((DateTimeOffset)value, dateConversion);
        }

        /// <summary>Formats a date according to the field policy.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="dateConversion">Policy for converting dates across time zones.</param>
        /// <returns>The timestamp text or null.</returns>
        protected virtual string DateToString(object value, DateConversion dateConversion)
        {
            return (value == null) ? null : DateTimeHelper.DateToString((DateTime)value, dateConversion);
        }

        /// <summary>Formats a time interval using the reference date.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="dateConversion">Policy for converting dates across time zones.</param>
        /// <returns>The timestamp text or null.</returns>
        protected virtual string TimeToString(object value, DateConversion dateConversion)
        {
            return (value == null) ? null : DateTimeHelper.TimeToString((TimeSpan)value, dateConversion);
        }

        /// <summary>Formats a Boolean using invariant lowercase text.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <returns>The Boolean text or null.</returns>
        protected virtual string BoolToString(object value)
        {
            return (value == null) ? null : value.ToString().ToLowerInvariant();
        }

        /// <summary>Encodes binary data as a decimal byte list.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <returns>The serialized byte list or null.</returns>
        protected virtual string BinaryToString(object value)
        {
            if (value == null)
            {
                return null;
            }

            byte[] bytes = (byte[])value;
            return bytes.ConvertToString();
        }
    }
}