using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Resources;
using RIAPP.DataService.Utils.Extensions;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Threading.Tasks;

namespace RIAPP.DataService.Utils
{
    /// <summary>Reads and writes reflected properties and dictionary-backed fields.</summary>
    public static class PropHelper
    {
        /// <summary>Checks whether a type uses dynamic field storage.</summary>
        /// <param name="type">CLR type to inspect.</param>
        /// <returns>True when the type uses the supported expando representation.</returns>
        public static bool IsExpando(Type type)
        {
            return type.IsAssignableTo(typeof(IDictionary<string, object>));
        }
        /// <summary>Reads a named property or dictionary entry.</summary>
        /// <param name="obj">Object to serialize.</param>
        /// <param name="propertyName">Name of the property to access.</param>
        /// <param name="throwErrors">True to propagate lookup failures.</param>
        /// <returns>The resolved value.</returns>
        public static object GetValue(object obj, string propertyName, bool throwErrors)
        {
            return _GetValue((dynamic)obj, propertyName, throwErrors);
        }

        /// <summary>Writes a named property or dictionary entry.</summary>
        /// <param name="obj">Object to serialize.</param>
        /// <param name="propertyName">Name of the property to access.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="throwErrors">True to propagate lookup failures.</param>
        /// <returns>True when the assignment succeeds.</returns>
        public static bool SetValue(object obj, string propertyName, object value, bool throwErrors)
        {
            return _SetValue((dynamic)obj, propertyName, value, throwErrors);
        }

        /// <summary>Decodes and assigns a field by its metadata path.</summary>
        /// <param name="entity">Entity whose values participate in this operation.</param>
        /// <param name="fullName">Dot-separated path from the entity root.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="valueConverter">Converter used to map scalar types.</param>
        /// <returns>The value returned by the assignment.</returns>
        public static object SetFieldValue(object entity, string fullName, Field fieldInfo, string value, IValueConverter valueConverter)
        {
            return _SetFieldValue((dynamic)entity, fullName, fieldInfo, value, valueConverter);
        }

        /// <summary>Awaits asynchronous invocation results and passes through synchronous values.</summary>
        /// <param name="invokeRes">Return value produced by reflection.</param>
        /// <returns>The unwrapped method result.</returns>
        public static async Task<object> GetMethodResult(object invokeRes)
        {
            System.Type typeInfo = invokeRes != null ? invokeRes.GetType() : null;
            if (typeInfo != null && invokeRes is Task)
            {
                await ((Task)invokeRes);
                if (typeInfo.IsGenericType)
                {
                    return typeInfo.GetProperty("Result").GetValue(invokeRes, null);
                }
                else
                {
                    return null;
                }
            }
            return invokeRes;
        }

        /// <summary>Follows a dotted property path on a CLR object.</summary>
        /// <param name="obj">Object to serialize.</param>
        /// <param name="propertyName">Dot-separated property path.</param>
        /// <param name="throwErrors">True to propagate lookup failures.</param>
        /// <returns>The resolved value or null for a suppressed missing property.</returns>
        private static object _GetValue(object obj, string propertyName, bool throwErrors)
        {
            string[] parts = propertyName.Split('.');
            Type enityType = obj.GetType();
            PropertyInfo pinfo = enityType.GetProperty(parts[0]);

            if (pinfo == null && throwErrors)
            {
                throw new Exception(string.Format(ErrorStrings.ERR_PROPERTY_IS_MISSING, enityType.Name, propertyName));
            }

            if (pinfo == null)
            {
                return null;
            }

            if (parts.Length == 1)
            {
                return pinfo.GetValue(obj, null);
            }

            object pval = pinfo.GetValue(obj, null) ?? throw new Exception(string.Format(ErrorStrings.ERR_PPROPERTY_ISNULL, enityType.Name, pinfo.Name));

            return GetValue(pval, string.Join(".", parts.Skip(1)), throwErrors);
        }

        /// <summary>Follows a dotted path through dictionary values.</summary>
        /// <param name="obj">Object to serialize.</param>
        /// <param name="propertyName">Dot-separated property path.</param>
        /// <param name="throwErrors">True to propagate lookup failures.</param>
        /// <returns>The resolved value or null for a suppressed missing key.</returns>
        private static object _GetValue(IDictionary<string, object> obj, string propertyName, bool throwErrors)
        {
            string[] parts = propertyName.Split('.');

            // Dictionary-backed (Expando) entities treat an absent key as a null value;
            // only the submitted fields exist in the dictionary (e.g. auto-generated keys are absent).
            bool isOk = obj.TryGetValue(propertyName, out object propValue);

            if (!isOk)
            {
                return null;
            }

            if (parts.Length == 1)
            {
                return propValue;
            }

            if (propValue == null)
            {
                return null;
            }

            return GetValue(propValue, string.Join(".", parts.Skip(1)), throwErrors);
        }

        /// <summary>Assigns a value through a CLR property path.</summary>
        /// <param name="obj">Object to serialize.</param>
        /// <param name="propertyName">Dot-separated property path.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="throwErrors">True to propagate lookup failures.</param>
        /// <returns>True if assigned, false for a suppressed lookup or write failure.</returns>
        private static bool _SetValue(object obj, string propertyName, object value, bool throwErrors)
        {
            string[] parts = propertyName.Split('.');
            Type enityType = obj.GetType();
            PropertyInfo pinfo = enityType.GetProperty(parts[0]);

            if (pinfo == null && throwErrors)
            {
                throw new Exception(string.Format(ErrorStrings.ERR_PROPERTY_IS_MISSING, enityType.Name, propertyName));
            }

            if (pinfo == null)
            {
                return false;
            }

            if (parts.Length == 1)
            {
                if (!pinfo.CanWrite)
                {
                    if (throwErrors)
                    {
                        throw new Exception(string.Format(ErrorStrings.ERR_PROPERTY_IS_READONLY, enityType.Name,
                            propertyName));
                    }

                    return false;
                }

                SetPropertyInfoValue(obj, pinfo, value);
                return true;
            }

            object pval = pinfo.GetValue(obj, null) ?? throw new Exception(string.Format(ErrorStrings.ERR_PPROPERTY_ISNULL, enityType.Name, pinfo.Name));

            return SetValue(pval, string.Join(".", parts.Skip(1)), value, throwErrors);
        }

        /// <summary>Assigns a value through a dictionary path, adding a missing leaf key.</summary>
        /// <param name="obj">Object to serialize.</param>
        /// <param name="propertyName">Dot-separated property path.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="throwErrors">True to propagate lookup failures.</param>
        /// <returns>True when the assignment succeeds.</returns>
        private static bool _SetValue(IDictionary<string, object> obj, string propertyName, object value, bool throwErrors)
        {
            string[] parts = propertyName.Split('.');

            if (parts.Length == 1)
            {
                if (obj.ContainsKey(propertyName))
                {
                    obj[propertyName] = value;
                }
                else
                {
                    obj.Add(propertyName, value);
                }

                return true;
            }

            bool isOk = obj.TryGetValue(propertyName, out object propValue);
            if (!isOk)
            {
                propValue = new Expando();
                obj[propertyName] = propValue;
            }

            return SetValue(propValue, string.Join(".", parts.Skip(1)), value, throwErrors);
        }

        /// <summary>Converts and assigns a field through an existing object path.</summary>
        /// <param name="entity">Entity whose values participate in this operation.</param>
        /// <param name="fullName">Dot-separated path from the entity root.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="valueConverter">Converter used to map scalar types.</param>
        /// <returns>The converted value assigned to the property.</returns>
        private static object _SetFieldValue(object entity, string fullName, Field fieldInfo, string value, IValueConverter valueConverter)
        {
            string[] parts = fullName.Split('.');
            Type enityType = entity.GetType();
            PropertyInfo pinfo = enityType.GetProperty(parts[0]) ?? throw new Exception(string.Format(ErrorStrings.ERR_PROPERTY_IS_MISSING, enityType.Name,
                    fieldInfo.fieldName));

            if (parts.Length == 1)
            {
                if (!pinfo.CanWrite)
                {
                    throw new Exception(string.Format(ErrorStrings.ERR_PROPERTY_IS_READONLY, enityType.Name,
                        fieldInfo.fieldName));
                }

                Type propType = pinfo.PropertyType;
                object val = valueConverter.DeserializeField(propType, fieldInfo, value);

                if (val != null)
                {
                    SetValue(entity, parts[0], val, true);
                }
                else
                {
                    if (propType.IsNullableType())
                    {
                        SetValue(entity, parts[0], val, true);
                    }
                    else if (!propType.IsValueType)
                    {
                        SetValue(entity, parts[0], val, true);
                    }
                    else
                    {
                        throw new Exception(string.Format(ErrorStrings.ERR_FIELD_IS_NOT_NULLABLE, fieldInfo.fieldName));
                    }
                }

                return val;
            }

            object pval = pinfo.GetValue(entity, null) ?? throw new Exception(string.Format(ErrorStrings.ERR_PPROPERTY_ISNULL, enityType.Name, pinfo.Name));

            return SetFieldValue(pval, string.Join(".", parts.Skip(1)), fieldInfo, value, valueConverter);
        }

        /// <summary>Converts and assigns a field, creating missing intermediate dictionaries.</summary>
        /// <param name="entity">Entity whose values participate in this operation.</param>
        /// <param name="fullName">Dot-separated path from the entity root.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <param name="valueConverter">Converter used to map scalar types.</param>
        /// <returns>The converted value stored at the leaf.</returns>
        private static object _SetFieldValue(IDictionary<string, object> entity, string fullName, Field fieldInfo, string value, IValueConverter valueConverter)
        {
            string[] parts = fullName.Split('.');

            if (parts.Length == 1)
            {
                object val = valueConverter.DeserializeField(fieldInfo, value);

                if (val != null)
                {
                    SetValue(entity, parts[0], val, true);
                }
                else
                {
                    if (fieldInfo.isNullable)
                    {
                        SetValue(entity, parts[0], val, true);
                    }
                    else
                    {
                        throw new Exception(string.Format(ErrorStrings.ERR_FIELD_IS_NOT_NULLABLE, fieldInfo.fieldName));
                    }
                }

                return val;
            }

            object pval = GetValue(entity, parts[0], false);
            if (pval == null)
            {
                pval = new Expando();
                entity.Add(parts[0], pval);
            }

            return SetFieldValue(pval, string.Join(".", parts.Skip(1)), fieldInfo, value, valueConverter);
        }

        /// <summary>Assigns a property after converting nullable enumeration values when necessary.</summary>
        /// <param name="targetObject">Object whose property is assigned.</param>
        /// <param name="property">Reflected property to set.</param>
        /// <param name="value">Value to convert or assign.</param>
        private static void SetPropertyInfoValue(object targetObject, PropertyInfo property, object value)
        {
            Type underlyingPropertyType = Nullable.GetUnderlyingType(property.PropertyType);

            // установка непустого значения в nullable enum
            if (IsEnumValue(underlyingPropertyType, value))
            {
                var enumObjectValue = Enum.ToObject(underlyingPropertyType, value);
                property.SetValue(targetObject, enumObjectValue, null);

                return;
            }

            property.SetValue(targetObject, value, null);
        }

        /// <summary>Checks whether a value can be assigned to an enumeration.</summary>
        /// <param name="enumType">Enumeration type to inspect.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <returns>True when the value is compatible with the enum.</returns>
        private static bool IsEnumValue(Type enumType, object value)
        {
            try
            {
                return (value is not null)
                    && (enumType?.IsEnum ?? false)
                    && Enum.IsDefined(enumType, value);
            }
            catch
            {
                return false;
            }
        }
    }
}
