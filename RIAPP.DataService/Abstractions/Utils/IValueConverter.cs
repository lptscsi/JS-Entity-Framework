using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Types;
using System;

namespace RIAPP.DataService.Utils
{
    /// <summary>Converts scalar values between the wire format and CLR types.</summary>
    public interface IValueConverter
    {
        /// <summary>Formats a CLR property value for the client.</summary>
        /// <param name="propType">Declared CLR property type.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <returns>The serialized scalar value.</returns>
        string SerializeField(Type propType, Field fieldInfo, object value);
        /// <summary>Decodes a field using its metadata type.</summary>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <returns>The converted CLR value.</returns>
        object DeserializeField(Field fieldInfo, string value);
        /// <summary>Decodes a field using the declared CLR property type.</summary>
        /// <param name="propType">Declared CLR property type.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <returns>The converted property value.</returns>
        object DeserializeField(Type propType, Field fieldInfo, string value);
        /// <summary>Parses a scalar with the specified date conversion policy.</summary>
        /// <param name="propType">Declared CLR property type.</param>
        /// <param name="dataType">Service type used for conversion.</param>
        /// <param name="dateConversion">Policy for converting dates across time zones.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <returns>The converted CLR value.</returns>
        object DeserializeValue(Type propType, DataType dataType, DateConversion dateConversion, string value);
        /// <summary>Maps a CLR type to the service type system.</summary>
        /// <param name="type">CLR type to inspect.</param>
        /// <returns>The corresponding service data type.</returns>
        DataType DataTypeFromType(Type type);
        /// <summary>Selects the default CLR representation for a service type.</summary>
        /// <param name="dataType">Service type used for conversion.</param>
        /// <returns>The mapped CLR type.</returns>
        Type TypeFromDataType(DataType dataType);
    }

    /// <summary>Binds scalar conversion to one domain service.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IValueConverter<TService> : IValueConverter
        where TService : BaseDomainService
    {

    }
}