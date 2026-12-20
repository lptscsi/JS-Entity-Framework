using System;
using System.ComponentModel;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Defines an entity set and the metadata needed to process its rows.</summary>
    public class DbSetInfo
    {
        #region Fields

        private readonly FieldsList _fields = [];

        #endregion

        /// <summary>Creates a named set with paging enabled and a default page size of 100.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        public DbSetInfo(string dbSetName)
        {
            this.dbSetName = dbSetName;
            enablePaging = true;
            pageSize = 100;
            _isTrackChanges = false;
        }

        /// <summary>Initializes a set with its field definitions.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <param name="fields">Field definitions to process.</param>
        public DbSetInfo(string dbSetName, FieldsList fields)
            : this(dbSetName)
        {
            _fields = fields;
        }

        /// <summary>Copies set settings and shares the source field definitions.</summary>
        /// <param name="other">Source definition to copy.</param>
        public DbSetInfo(DbSetInfo other)
        {
            dbSetName = other.dbSetName;
            _fields = other._fields;
            enablePaging = other.enablePaging;
            pageSize = other.pageSize;
            _isTrackChanges = other._isTrackChanges;
            _EntityType = other._EntityType;
            _HandlerType = other._HandlerType;
            _ValidatorType = other._ValidatorType;
        }

        /// <summary>Copies set settings while replacing the field definitions.</summary>
        /// <param name="other">Source definition to copy.</param>
        /// <param name="fields">Field definitions to process.</param>
        public DbSetInfo(DbSetInfo other, FieldsList fields)
            : this(other)
        {
            _fields = fields;
        }

        /// <summary>Provides the ordered field definitions for this set.</summary>
        public IFieldsList fieldInfos => _fields;

        /// <summary>Indicates whether a nonnegative page index enables paging.</summary>
        public bool enablePaging { get; set; }

        /// <summary>Specifies the configured number of rows per page.</summary>
        public int pageSize { get; set; }

        /// <summary>Identifies the set in requests and relationships.</summary>
        public string dbSetName { get; set; }

        #region Server Side Properties

        /// <summary>Returns fields included in serialized results.</summary>
        /// <returns>Fields ordered by result ordinal.</returns>
        public Field[] GetInResultFields()
        {
            return _fields.GetInResultFields();
        }

        /// <summary>Returns fields forming the entity key.</summary>
        /// <returns>Key fields in primary-key order.</returns>
        public Field[] GetPKFields()
        {
            return _fields.GetPKFields();
        }

        /// <summary>Locates the field used for optimistic concurrency.</summary>
        /// <returns>The version field or null if absent.</returns>
        public Field GetTimeStampField()
        {
            return _fields.GetTimeStampField();
        }

#pragma warning disable IDE1006 // Naming Styles
        /// <summary>Identifies the CLR model materialized for this set.</summary>
        internal Type _EntityType { get; set; }
#pragma warning restore IDE1006 // Naming Styles

#pragma warning disable IDE1006 // Naming Styles
        /// <summary>Identifies the manager handling set operations.</summary>
        internal Type _HandlerType { get; set; }
#pragma warning restore IDE1006 // Naming Styles

#pragma warning disable IDE1006 // Naming Styles
        /// <summary>Identifies the model validator for this set.</summary>
        internal Type _ValidatorType { get; set; }
#pragma warning restore IDE1006 // Naming Styles

        /// <summary>Controls whether changes to this set are recorded.</summary>
        [DefaultValue(false)]
#pragma warning disable IDE1006 // Naming Styles
        internal bool _isTrackChanges { get; set; }
#pragma warning restore IDE1006 // Naming Styles

        #endregion

    }
}