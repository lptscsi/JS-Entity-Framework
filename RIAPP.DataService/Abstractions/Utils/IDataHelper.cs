using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using System;

namespace RIAPP.DataService.Utils
{
    /// <summary>Converts fields and parameters using the service's metadata.</summary>
    public interface IDataHelper
    {
        /// <summary>Serializes a field on the supplied entity.</summary>
        /// <param name="entity">Entity whose values participate in this operation.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <returns>The wire value, including nested values for complex fields.</returns>
        object SerializeField(object entity, Field fieldInfo);
        /// <summary>Reads and serializes a field by its full path.</summary>
        /// <param name="fieldOwner">Instance containing the field.</param>
        /// <param name="fullName">Dot-separated path from the entity root.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <returns>The scalar wire representation.</returns>
        string SerializeField(object fieldOwner, string fullName, Field fieldInfo);
        /// <summary>Converts a client value to the corresponding entity field type.</summary>
        /// <param name="entityType">CLR type of the entity.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="value">Value to convert or assign.</param>
        /// <returns>The converted value.</returns>
        object DeserializeField(Type entityType, Field fieldInfo, object value);
        /// <summary>Assigns a wire value to a field by its full path.</summary>
        /// <param name="entity">Entity whose values participate in this operation.</param>
        /// <param name="fullName">Dot-separated path from the entity root.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="value">Serialized field value to write.</param>
        /// <returns>The result of the field assignment.</returns>
        object SetFieldValue(object entity, string fullName, Field fieldInfo, string value);
        /// <summary>Decodes a method argument according to its declared type.</summary>
        /// <param name="paramType">Declared CLR parameter type.</param>
        /// <param name="pinfo">Parameter definition used for conversion.</param>
        /// <param name="isArray">True for an array parameter.</param>
        /// <param name="val">Serialized input value.</param>
        /// <returns>The value to pass to the method.</returns>
        object ParseParameter(Type paramType, ParamMetadata pinfo, bool isArray, string val);
        /// <summary>Resolves a field by its complete metadata path.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <param name="fullName">Dot-separated path from the entity root.</param>
        /// <returns>The matching field definition.</returns>
        Field GetFieldInfo(DbSetInfo dbSetInfo, string fullName);
        /// <summary>Visits the root field and its nested fields with their full paths.</summary>
        /// <param name="path">Path prefix for nested fields.</param>
        /// <param name="rootField">Starting field for the traversal.</param>
        /// <param name="callBack">Action invoked with each full path and field.</param>
        void ForEachFieldInfo(string path, Field rootField, Action<string, Field> callBack);
    }

    /// <summary>Scopes field conversion to a service type.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IDataHelper<TService> : IDataHelper
        where TService : BaseDomainService
    {
    }
}