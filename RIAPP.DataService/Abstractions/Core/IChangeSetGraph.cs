using RIAPP.DataService.Core.Types;
using System.Collections.Generic;

namespace RIAPP.DataService.Core
{
    /// <summary>Organizes submitted rows by operation and tracks associations between them.</summary>
    public interface IChangeSetGraph
    {
        /// <summary>Enumerates all prepared rows in dependency order.</summary>
        IEnumerable<RowInfo> AllList { get; }
        /// <summary>Provides the original request whose rows the graph indexes.</summary>
        ChangeSetRequest ChangeSet { get; }
        /// <summary>Enumerates rows in reverse dependency order for deletion.</summary>
        IEnumerable<RowInfo> DeleteList { get; }
        /// <summary>Enumerates new rows with parents before their dependents.</summary>
        IEnumerable<RowInfo> InsertList { get; }
        /// <summary>Enumerates modified rows in dependency order.</summary>
        IEnumerable<RowInfo> UpdateList { get; }

        /// <summary>Looks up submitted relationships originating at a parent row.</summary>
        /// <param name="parent">Principal row in the submitted change set.</param>
        /// <returns>The outgoing links in request order, or an empty array.</returns>
        ParentChildNode[] GetChildren(RowInfo parent);
        /// <summary>Looks up submitted relationships ending at a child row.</summary>
        /// <param name="child">Dependent row in the submitted change set.</param>
        /// <returns>The incoming links in request order, or an empty array.</returns>
        ParentChildNode[] GetParents(RowInfo child);
        /// <summary>Orders submitted sets by metadata dependencies.</summary>
        /// <returns>The ordered sets, retaining dependencies through omitted intermediate sets.</returns>
        DbSet[] GetSortedDbSets();
    }
}