using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Resources;
using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;
using System.Linq;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Exposes field metadata and its derived lookup indexes.</summary>
    public interface IFieldsList : IReadOnlyList<Field>
    {
        /// <summary>Selects the fields serialized for each row.</summary>
        /// <returns>The included fields in ordinal order.</returns>
        public Field[] GetInResultFields();

        /// <summary>Selects the primary key fields.</summary>
        /// <returns>The fields in key position order.</returns>
        public Field[] GetPKFields();

        /// <summary>Finds the concurrency token.</summary>
        /// <returns>The version field or null if none is declared.</returns>
        public Field GetTimeStampField();

        /// <summary>Looks up fields by their full paths.</summary>
        /// <returns>The field index built during initialization.</returns>
        /// <exception cref="System.InvalidOperationException">The field list has not been initialized.</exception>
        public IReadOnlyDictionary<string, Field> GetFieldByNames();
    }

    /// <summary>Maintains field order and derived indexes for one entity set.</summary>
    public class FieldsList : List<Field>, IFieldsList
    {
        private Dictionary<string, Field> _fieldsByNames = [];
        private readonly Lazy<Field[]> _inResultFields;
        private readonly Lazy<Field[]> _pkFields;
        private readonly Lazy<Field> _timestampField;
        private bool _isInitialized = false;

        /// <summary>Creates an empty field collection.</summary>
        public FieldsList()
        {
            _inResultFields = new Lazy<Field[]>(
              () => [.. this.Where(f => f.GetIsIncludeInResult()).OrderBy(f => f.GetOrdinal())], true);
            _pkFields = new Lazy<Field[]>(
                    () => [.. this.Where(fi => fi.isPrimaryKey > 0).OrderBy(fi => fi.isPrimaryKey)], true);
            _timestampField = new Lazy<Field>(() => this.Where(fi => fi.fieldType == FieldType.RowTimeStamp).FirstOrDefault(),
                    true);
        }

        /// <summary>Copies the supplied field definitions.</summary>
        /// <param name="other">Source definition to copy.</param>
        public FieldsList(IFieldsList other)
            : this()
        {
            this.AddRange(other);
        }

        /// <inheritdoc/>
        public Field[] GetInResultFields()
        {
            return _inResultFields.Value;
        }

        /// <inheritdoc/>
        public Field[] GetPKFields()
        {
            return _pkFields.Value;
        }

        /// <inheritdoc/>
        public Field GetTimeStampField()
        {
            return _timestampField.Value;
        }

        /// <inheritdoc/>
        public IReadOnlyDictionary<string, Field> GetFieldByNames()
        {
            if (!_isInitialized)
            {
                throw new InvalidOperationException("The FieldList is not initialized");
            }
            return _fieldsByNames;
        }

        /// <summary>Assigns paths and ordinals, builds indexes and verifies the primary key.</summary>
        /// <param name="dataHelper">Field and argument conversion service.</param>
        /// <exception cref="System.InvalidOperationException">The field list has already been initialized.</exception>
        /// <exception cref="RIAPP.DataService.Core.Exceptions.DomainServiceException">No primary key is defined.</exception>
        public void Initialize(IDataHelper dataHelper)
        {
            if (_isInitialized)
            {
                throw new InvalidOperationException("The FieldList is already initialized");
            }

            static void SetOrdinal(Field[] fieldInfos)
            {
                int cnt = fieldInfos.Length;
                for (int i = 0; i < cnt; ++i)
                {
                    fieldInfos[i].SetOrdinal(i);
                    if (fieldInfos[i].fieldType == FieldType.Object)
                    {
                        SetOrdinal([.. fieldInfos[i].nested]);
                    }
                }
            }

            Field[] fieldInfos = [.. this];
            int cnt = fieldInfos.Length;

            for (int i = 0; i < cnt; ++i)
            {
                dataHelper.ForEachFieldInfo("", fieldInfos[i], (fullName, fieldInfo) =>
                {
                    fieldInfo.SetFullName(fullName);
                    _fieldsByNames.Add(fullName, fieldInfo);
                });
            }

            SetOrdinal(fieldInfos);
            Field[] pkFields = this.GetPKFields();

            if (pkFields.Length < 1)
            {
                throw new DomainServiceException(string.Format(ErrorStrings.ERR_DBSET_HAS_NO_PK, ""));
            }

            _isInitialized = true;
        }
    }
}
