using RIAPP.DataService.Annotations;
using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAppDemo.BLL.DataServices;
using System;
using System.Collections.Generic;

namespace RIAppDemo.BLL.DataManagers
{
    /// <summary>
    /// Handles queries and row operations for the runtime-defined child <see cref="Expando"/> set
    /// <c>DynamicItemDetail</c>. A separate handler type is required so its query method is bound only to the
    /// detail set rather than to every set using the same handler type.
    /// </summary>
    public class DynamicItemDetailDM : BaseDataManager<DynamicDataService, Expando>
    {
        [Query]
        public QueryResult<Expando> ReadDynamicItemDetails()
        {
            QueryRequest queryInfo = CurrentQueryInfo;
            RunTimeMetadata metadata = DataService.GetMetadata();
            DbSetInfo dbSetInfo = metadata.DbSets[DynamicDataService.DETAIL_DBSET_NAME];
            List<Expando> rows = DataService.Store.GetDetailRows();
            return DynamicQueryHelper.Query(rows, queryInfo, dbSetInfo, ServiceContainer.DataHelper);
        }

        public void Insert(Expando expando)
        {
            DataService.StageDetailInsert(expando);
        }

        public void Update(Expando expando)
        {
            DataService.StageDetailUpdate(expando);
        }

        public void Delete(Expando expando)
        {
            DataService.StageDetailDelete(expando);
        }

        [Refresh]
        public Expando RefreshDynamicItemDetail(RefreshRequest refreshInfo)
        {
            object[] pkValues = refreshInfo.rowInfo.GetPKValues(ServiceContainer.DataHelper);
            int id = Convert.ToInt32(pkValues[0]);
            return DataService.Store.GetDetailById(id)
                ?? throw new RIAPP.DataService.Core.Exceptions.DomainServiceException(
                    $"The detail record with Id {id} no longer exists.");
        }
    }
}
