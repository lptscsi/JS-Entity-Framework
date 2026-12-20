using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Resources;
using RIAPP.DataService.Utils.Extensions;
using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;

namespace RIAPP.DataService.Utils
{
    /// <summary>Maps field paths and method parameters between CLR objects and wire values.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="serializer">Serializer used for client payloads.</param>
    /// <param name="valueConverter">Converter used to map scalar types.</param>
    public class DataHelper<TService>(ISerializer serializer, IValueConverter<TService> valueConverter) : IDataHelper<TService>
        where TService : BaseDomainService
    {
        private readonly IValueConverter<TService> _valueConverter = valueConverter ?? throw new ArgumentNullException(nameof(valueConverter));
        private readonly ISerializer _serializer = serializer ?? throw new ArgumentNullException(nameof(serializer), ErrorStrings.ERR_NO_SERIALIZER);

        /// <summary>Decodes text using the configured serializer.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="val">Serialized input value.</param>
        /// <returns>The payload as the requested type.</returns>
        protected T Deserialize<T>(string val)
        {
            return (T)_serializer.DeSerialize(val, typeof(T));
        }

        /// <summary>Projects a complex property into ordered wire values.</summary>
        /// <param name="fieldOwner">Instance containing the field.</param>
        /// <param name="objectFieldInfo">Metadata for the containing object field.</param>
        /// <returns>Values arranged by nested field ordinal.</returns>
        protected object[] SerializeObjectField(object fieldOwner, Field objectFieldInfo)
        {
            Field[] fieldInfos = objectFieldInfo.GetNestedInResultFields();
            object[] res = new object[fieldInfos.Length];

            for (int i = 0; i < fieldInfos.Length; ++i)
            {
                res[i] = SerializeField(fieldOwner, fieldInfos[i]);
            }

            return res;
        }

        /// <summary>Decodes the components of a complex field.</summary>
        /// <param name="entityType">CLR type of the entity.</param>
        /// <param name="objectFieldInfo">Metadata for the containing object field.</param>
        /// <param name="values">Submitted field values and change flags.</param>
        /// <returns>The converted nested values in field order.</returns>
        protected object[] DeSerializeObjectField(Type entityType, Field objectFieldInfo, object[] values)
        {
            Field[] fieldInfos = objectFieldInfo.GetNestedInResultFields();
            object[] res = new object[fieldInfos.Length];

            for (int i = 0; i < fieldInfos.Length; ++i)
            {
                res[i] = DeserializeField(entityType, fieldInfos[i], values[i]);
            }

            return res;
        }

        /// <inheritdoc/>
        public object SetFieldValue(object entity, string fullName, Field fieldInfo, string value)
        {
            return PropHelper.SetFieldValue(entity, fullName, fieldInfo, value, _valueConverter);
        }

        /// <summary>Serializes a field on the supplied owner.</summary>
        /// <param name="fieldOwner">Instance containing the field.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <returns>A scalar representation or nested array.</returns>
        public object SerializeField(object fieldOwner, Field fieldInfo)
        {
            return SerializeField(fieldOwner, fieldInfo, false);
        }

        /// <summary>Converts a field while controlling missing-property handling.</summary>
        /// <param name="fieldOwner">Instance containing the field.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="optional">Whether a missing value is permitted.</param>
        /// <returns>The serialized scalar or complex value.</returns>
        protected virtual object SerializeField(object fieldOwner, Field fieldInfo, bool optional)
        {
            object propValue = PropHelper.GetValue((dynamic)fieldOwner, fieldInfo.fieldName, !optional);
            Type propType = propValue == null ? typeof(string) : propValue.GetType();

            return (fieldInfo.fieldType == FieldType.Object) ?
                (object)SerializeObjectField(propValue, fieldInfo) :
                _valueConverter.SerializeField(propType, fieldInfo, propValue);
        }

        /// <inheritdoc/>
        public string SerializeField(object fieldOwner, string fullName, Field fieldInfo)
        {
            string[] parts = fullName.Split('.');

            if (parts.Length == 1)
            {
                object fieldValue = PropHelper.GetValue(fieldOwner, fieldInfo.fieldName, true);
                Type propType = fieldValue == null ? typeof(string) : fieldValue.GetType();
                return _valueConverter.SerializeField(propType, fieldInfo, fieldValue);
            }

            for (int i = 0; i < parts.Length - 1; i += 1)
            {
                fieldOwner = PropHelper.GetValue(fieldOwner, parts[i], true);
            }

            return SerializeField(fieldOwner, parts[parts.Length - 1], fieldInfo);
        }

        /// <inheritdoc/>
        public object DeserializeField(Type entityType, Field fieldInfo, object value)
        {
            bool isDictionary = PropHelper.IsExpando(entityType);
            if (!isDictionary)
            {
                PropertyInfo propInfo = entityType.GetProperty(fieldInfo.fieldName);

                if (propInfo == null)
                {
                    throw new Exception(string.Format(ErrorStrings.ERR_PROPERTY_IS_MISSING, entityType.Name, fieldInfo.fieldName));
                }

                if (fieldInfo.fieldType == FieldType.Object)
                {
                    return DeSerializeObjectField(propInfo.PropertyType, fieldInfo, (object[])value);
                }
                else
                {
                    return _valueConverter.DeserializeField(propInfo.PropertyType, fieldInfo, (string)value);
                }
            }
            else
            {
                if (fieldInfo.fieldType == FieldType.Object)
                {
                    return DeSerializeObjectField(typeof(Expando), fieldInfo, (object[])value);
                }
                else
                {
                    return _valueConverter.DeserializeField(fieldInfo, (string)value);
                }
            }

        }

        /// <summary>Decodes array elements using the parameter metadata.</summary>
        /// <param name="elementType">CLR type of the sequence elements.</param>
        /// <param name="pinfo">Parameter definition used for conversion.</param>
        /// <param name="arr">Array to inspect.</param>
        /// <returns>A sequence of converted elements.</returns>
        private IEnumerable ToEnumerable(Type elementType, ParamMetadata pinfo, string[] arr)
        {
            foreach (string v in arr)
            {
                yield return ParseParameter(elementType, pinfo, false, v);
            }
        }

        /// <summary>Materializes a typed array argument from serialized input.</summary>
        /// <param name="paramType">Declared CLR parameter type.</param>
        /// <param name="pinfo">Parameter definition used for conversion.</param>
        /// <param name="val">Serialized input value.</param>
        /// <returns>The decoded argument array.</returns>
        private object ParseArray(Type paramType, ParamMetadata pinfo, string val)
        {
            string[] arr = Deserialize<string[]>(val);

            if (arr == null)
            {
                return null;
            }

            Type elementType = paramType.GetElementType();

            IEnumerable data = ToEnumerable(elementType, pinfo, arr);

            return data.ToArray(elementType);
        }

        /// <inheritdoc/>
        public object ParseParameter(Type paramType, ParamMetadata pinfo, bool isArray, string val)
        {
            return (isArray && val != null) ? ParseArray(paramType, pinfo, val) : _valueConverter.DeserializeValue(paramType, pinfo.dataType, pinfo.dateConversion, val);
        }

        /// <inheritdoc/>
        public Field GetFieldInfo(DbSetInfo dbSetInfo, string fullName)
        {
            IReadOnlyDictionary<string, Field> fieldsByName = dbSetInfo.fieldInfos.GetFieldByNames();
            return fieldsByName[fullName];
        }

        /// <inheritdoc/>
        public void ForEachFieldInfo(string path, Field rootField, Action<string, Field> callBack)
        {
            if (rootField.fieldType == FieldType.Object)
            {
                callBack(path + rootField.fieldName, rootField);
                rootField.nested.ForEach(
                    fieldInfo => { ForEachFieldInfo(path + rootField.fieldName + ".", fieldInfo, callBack); });
            }
            else
            {
                callBack(path + rootField.fieldName, rootField);
            }
        }
    }
}