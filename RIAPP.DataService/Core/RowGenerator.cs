using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;
using System.Linq;

namespace RIAPP.DataService.Core
{
    /// <summary>Converts entities into positional wire rows using the set's declared column order.</summary>
    internal class RowGenerator
    {
        private readonly IDataHelper _dataHelper;
        private readonly IEnumerable<object> _dataSource;
        private readonly DbSetInfo _dbSetInfo;
        private readonly Field[] fieldInfos;
        private readonly Field[] pkInfos;

        /// <summary>Captures the projected fields and primary-key order for the source sequence.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <param name="dataSource">Entities to convert in enumeration order.</param>
        /// <param name="dataHelper">Field and argument conversion service.</param>
        public RowGenerator(DbSetInfo dbSetInfo, IEnumerable<object> dataSource, IDataHelper dataHelper)
        {
            _dbSetInfo = dbSetInfo ?? throw new ArgumentNullException(nameof(dbSetInfo));
            _dataSource = dataSource ?? throw new ArgumentNullException(nameof(dataSource));
            _dataHelper = dataHelper ?? throw new ArgumentNullException(nameof(dataHelper));
            fieldInfos = _dbSetInfo.GetInResultFields();
            pkInfos = _dbSetInfo.GetPKFields();
        }

        /// <summary>Converts the source once while the request scope is active.</summary>
        /// <returns>Materialized rows in source order.</returns>
        /// <remarks>Conversion completes before the caller leaves the active request. A missing primary-key value prevents row creation.</remarks>
        public IEnumerable<Row> CreateRows()
        {
            // Complete field conversion before leaving the request and its error handler.
            return _dataSource.Select(CreateRow).ToArray();
        }

        /// <summary>Converts source entities and keeps the first row for each serialized key.</summary>
        /// <returns>Materialized rows with distinct keys.</returns>
        public IEnumerable<Row> CreateDistinctRows()
        {
            return _dataSource.Select(CreateRow).DistinctBy(row => row.k).ToArray();
        }

        /// <summary>Builds a row and its composite key in metadata key order.</summary>
        /// <param name="entity">Entity whose values participate in this operation.</param>
        /// <returns>The serialized field values and key.</returns>
        private Row CreateRow(object entity)
        {
            int fieldCnt = fieldInfos.Length;
            string[] pk = new string[pkInfos.Length];
            object[] v = new object[fieldCnt];
            for (int i = 0; i < fieldCnt; ++i)
            {
                Field fieldInfo = fieldInfos[i];
                object fv = _dataHelper.SerializeField(entity, fieldInfo);

                int keyIndex = Array.IndexOf(pkInfos, fieldInfo);
                if (keyIndex > -1)
                {
                    if (fv == null)
                    {
                        throw new Exception(string.Format("Primary Key Field \"{0}\" Has a NULL Value", fieldInfo.GetFullName()));
                    }

                    pk[keyIndex] = fv.ToString();
                }
                v[i] = fv;
            }
            string k = string.Join(";", pk);
            return new Row(v, k);
        }
    }
}
