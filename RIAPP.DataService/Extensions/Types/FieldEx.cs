using System.Linq;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Exposes field paths, ordinals and generated type names.</summary>
    public static class FieldEx
    {
        /// <summary>Builds column descriptions for a complex field.</summary>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <returns>The nested columns in result order.</returns>
        public static Column[] GetNames(this Field fieldInfo)
        {
            return [.. fieldInfo.GetNestedInResultFields()
                    .Select(fi =>
                            new Column
                            {
                                name = fi.fieldName,
                                nested = fi.fieldType == FieldType.Object ? fi.GetNames() : null
                            })];
        }

        /// <summary>Gets a field's position in the containing list.</summary>
        /// <param name="field">Field whose metadata is being accessed.</param>
        /// <returns>The zero-based ordinal.</returns>
        public static int GetOrdinal(this Field field)
        {
            return field._ordinal;
        }

        /// <summary>Assigns a field's position in its containing list.</summary>
        /// <param name="field">Field whose metadata is being accessed.</param>
        /// <param name="ordinal">Zero-based field position.</param>
        public static void SetOrdinal(this Field field, int ordinal)
        {
            field._ordinal = ordinal;
        }

        /// <summary>Gets the path from the root entity to a field.</summary>
        /// <param name="field">Field whose metadata is being accessed.</param>
        /// <returns>The dot-separated field path.</returns>
        public static string GetFullName(this Field field)
        {
            return field._FullName;
        }

        /// <summary>Records the qualified path during metadata initialization.</summary>
        /// <param name="field">Field whose metadata is being accessed.</param>
        /// <param name="fullName">Dot-separated path from the entity root.</param>
        public static void SetFullName(this Field field, string fullName)
        {
            field._FullName = fullName;
        }

        /// <summary>Gets the type used by the TypeScript generator.</summary>
        /// <param name="field">Field whose metadata is being accessed.</param>
        /// <returns>The generated client type name.</returns>
        public static string GetTypeScriptDataType(this Field field)
        {
            return field._TypeScriptDataType;
        }

        /// <summary>Records the generated TypeScript field type.</summary>
        /// <param name="field">Field whose metadata is being accessed.</param>
        /// <param name="typeScriptDataType">Client type expression for the field.</param>
        public static void SetTypeScriptDataType(this Field field, string typeScriptDataType)
        {
            field._TypeScriptDataType = typeScriptDataType;
        }

        /// <summary>Retrieves the declared type name override.</summary>
        /// <param name="field">Field whose metadata is being accessed.</param>
        /// <returns>The optional type name from metadata.</returns>
        public static string GetDataTypeName(this Field field)
        {
            return field.dataTypeName;
        }

        /// <summary>Sets the type name override for a field.</summary>
        /// <param name="field">Field whose metadata is being accessed.</param>
        /// <param name="dataTypeName">Name used to identify the field type.</param>
        public static void SetDataTypeName(this Field field, string dataTypeName)
        {
            field.dataTypeName = dataTypeName;
        }
    }
}