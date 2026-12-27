using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;
using System.Linq;

namespace RIAPP.DataService.Core
{
    /// <summary>Builds related result sets using the service's runtime metadata.</summary>
    /// <param name="metadata">Resolved schema for the operation.</param>
    /// <param name="dataHelper">Field and argument conversion service.</param>
    internal class SubsetsGenerator(RunTimeMetadata metadata, IDataHelper dataHelper)
    {
        private readonly IDataHelper _dataHelper = dataHelper ?? throw new ArgumentNullException(nameof(dataHelper));
        private readonly RunTimeMetadata _metadata = metadata ?? throw new ArgumentNullException(nameof(metadata));

        /// <summary>Converts each related result and removes duplicate row keys within it.</summary>
        /// <param name="subResults">Related result sets returned by the handler.</param>
        /// <returns>The materialized subsets in submission order.</returns>
        public SubsetList CreateSubsets(IEnumerable<SubResult> subResults)
        {
            SubsetList result = [];
            if (subResults == null)
            {
                return result;
            }

            foreach (SubResult subResult in subResults)
            {
                DbSetInfo dbSetInfo = _metadata.DbSets[subResult.dbSetName];

                if (result.Any(r => r.dbSetName == subResult.dbSetName))
                {
                    throw new DomainServiceException(string.Format("The included sub results already have DbSet {0} entities", dbSetInfo.dbSetName));
                }

                RowGenerator rowGenerator = new(dbSetInfo, subResult.result, _dataHelper);

                Subset current = new()
                {
                    dbSetName = dbSetInfo.dbSetName,
                    rows = rowGenerator.CreateDistinctRows(),
                    columns = dbSetInfo.GetColumns()
                };

                result.Add(current);
            }

            return result;
        }
    }
}