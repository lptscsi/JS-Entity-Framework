using System;
using System.Linq;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Connects set metadata to server handlers and client result columns.</summary>
    public static class DbSetInfoEx
    {
        /// <summary>Projects serializable fields into column definitions.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <returns>Columns in wire order including nested definitions.</returns>
        public static Column[] GetColumns(this DbSetInfo dbSetInfo)
        {
            return [.. dbSetInfo.GetInResultFields().Select(fi =>
                            new Column
                            {
                                name = fi.fieldName,
                                nested = fi.fieldType == FieldType.Object ? fi.GetNames() : null
                            })];
        }

        /// <summary>Checks whether this set records changes.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <returns>True when change tracking is enabled.</returns>
        public static bool GetIsTrackChanges(this DbSetInfo dbSetInfo)
        {
            return dbSetInfo._isTrackChanges;
        }

        /// <summary>Configures whether mutations produce change records.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <param name="value">Value to convert or assign.</param>
        public static void SetIsTrackChanges(this DbSetInfo dbSetInfo, bool value)
        {
            dbSetInfo._isTrackChanges = value;
        }

        /// <summary>Identifies the entity materialized for this set.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <returns>The registered CLR entity type.</returns>
        public static Type GetEntityType(this DbSetInfo dbSetInfo)
        {
            return dbSetInfo._EntityType;
        }

        /// <summary>Binds a CLR entity type to the set.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <param name="value">Value to convert or assign.</param>
        public static void SetEntityType(this DbSetInfo dbSetInfo, Type value)
        {
            dbSetInfo._EntityType = value;
        }

        /// <summary>Finds the manager registered for this set.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <returns>The configured handler type, if any.</returns>
        public static Type GetHandlerType(this DbSetInfo dbSetInfo)
        {
            return dbSetInfo._HandlerType;
        }

        /// <summary>Associates a data manager with the set.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <param name="value">Value to convert or assign.</param>
        public static void SetHandlerType(this DbSetInfo dbSetInfo, Type value)
        {
            dbSetInfo._HandlerType = value;
        }

        /// <summary>Finds the validator registered for this set.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <returns>The configured validator type, if any.</returns>
        public static Type GetValidatorType(this DbSetInfo dbSetInfo)
        {
            return dbSetInfo._ValidatorType;
        }

        /// <summary>Associates a model validator with the set.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <param name="value">Value to convert or assign.</param>
        public static void SetValidatorType(this DbSetInfo dbSetInfo, Type value)
        {
            dbSetInfo._ValidatorType = value;
        }
    }
}