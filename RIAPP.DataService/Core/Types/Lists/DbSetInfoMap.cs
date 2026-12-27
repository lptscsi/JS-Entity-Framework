using RIAPP.DataService.Core.Metadata;
using System;
using System.Collections.Generic;
using System.Linq;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Indexes set definitions by name and CLR model.</summary>
    public class DbSetInfoMap : Dictionary<string, DbSetInfo>
    {
        private readonly Lazy<ILookup<Type, DbSetInfo>> _dbSetsByEntityType;

        /// <summary>Builds a name index from existing set records.</summary>
        /// <param name="dbSetRecMap">Set definitions paired with resolved fields.</param>
        public DbSetInfoMap(IDictionary<string, DbSetRec> dbSetRecMap) :
            base(dbSetRecMap.Select(v => new KeyValuePair<string, DbSetInfo>(v.Key, new DbSetInfo(v.Value.dbSetInfo, v.Value.fieldList))))
        {
            _dbSetsByEntityType = new Lazy<ILookup<Type, DbSetInfo>>(() =>
            {
                return this.Values.ToLookup(v => v.GetEntityType());
            }, true);
        }

        /// <summary>Builds the index from a sequence of resolved set records.</summary>
        /// <param name="dbSetRecs">Set definitions paired with resolved fields.</param>
        public DbSetInfoMap(IEnumerable<DbSetRec> dbSetRecs) :
            base(dbSetRecs.Select(v => new KeyValuePair<string, DbSetInfo>(v.dbSetInfo.dbSetName, new DbSetInfo(v.dbSetInfo, v.fieldList))))
        {
            _dbSetsByEntityType = new Lazy<ILookup<Type, DbSetInfo>>(() =>
            {
                return this.Values.ToLookup(v => v.GetEntityType());
            }, true);
        }

        /// <summary>Groups sets sharing the same CLR entity type.</summary>
        public ILookup<Type, DbSetInfo> DbSetsByEntityType => _dbSetsByEntityType.Value;
    }
}
