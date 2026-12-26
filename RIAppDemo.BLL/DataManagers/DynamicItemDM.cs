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
    /// Handles queries and row operations for the runtime-defined <see cref="Expando"/> set.
    /// Row handlers stage changes on the scoped domain service; persistence happens in ExecuteChangeSet.
    /// </summary>
    public class DynamicItemDM : BaseDataManager<DynamicDataService, Expando>
    {
        [Query]
        public QueryResult<Expando> ReadDynamicItems()
        {
            QueryRequest queryInfo = CurrentQueryInfo;
            RunTimeMetadata metadata = DataService.GetMetadata();
            DbSetInfo dbSetInfo = metadata.DbSets[DynamicDataService.DBSET_NAME];
            List<Expando> rows = DataService.Store.GetRows();
            return DynamicQueryHelper.Query(rows, queryInfo, dbSetInfo, ServiceContainer.DataHelper);
        }

        public void Insert(Expando expando)
        {
            DataService.StageInsert(expando);
        }

        public void Update(Expando expando)
        {
            DataService.StageUpdate(expando);
        }

        public void Delete(Expando expando)
        {
            DataService.StageDelete(expando);
        }

        [Refresh]
        public Expando RefreshDynamicItem(RefreshRequest refreshInfo)
        {
            object[] pkValues = refreshInfo.rowInfo.GetPKValues(ServiceContainer.DataHelper);
            int id = Convert.ToInt32(pkValues[0]);
            return DataService.Store.GetById(id)
                ?? throw new RIAPP.DataService.Core.Exceptions.DomainServiceException(
                    $"The record with Id {id} no longer exists.");
        }
    }
}
