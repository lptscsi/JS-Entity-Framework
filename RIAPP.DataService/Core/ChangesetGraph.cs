using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Resources;
using System;
using System.Collections.Generic;
using System.Linq;

namespace RIAPP.DataService.Core
{
    /// <summary>Represents one association between two submitted rows.</summary>
    /// <param name="childRow">Dependent end of this link.</param>
    public class ParentChildNode(RowInfo childRow)
    {
        /// <summary>Provides the dependent end of the relationship.</summary>
        public RowInfo ChildRow { get; set; } = childRow;

        /// <summary>Provides the principal end of the relationship.</summary>
        public RowInfo ParentRow { get; set; }

        /// <summary>Describes how the parent key maps to the child.</summary>
        public Association Association { get; set; }
    }

    /// <summary>Orders entity sets by metadata dependencies and indexes the submitted relationships.</summary>
    /// <param name="changeSet">Batch of related changes submitted by the client.</param>
    /// <param name="metadata">Resolved schema for the operation.</param>
    /// <remarks>Dependencies describe entity sets, independently of relationships between records on a canvas. Self-references preserve the submitted row order.</remarks>
    internal class ChangeSetGraph(ChangeSetRequest changeSet, RunTimeMetadata metadata) : IChangeSetGraph
    {
        private readonly LinkedList<RowInfo> _allList = new();
        private readonly LinkedList<RowInfo> _deleteList = new();
        private readonly LinkedList<RowInfo> _insertList = new();
        private readonly RunTimeMetadata _metadata = metadata ?? throw new ArgumentNullException(nameof(metadata));
        private readonly LinkedList<RowInfo> _updateList = new();
        private DbSet[] sortedDbSets;
        private readonly Dictionary<RowInfo, List<ParentChildNode>> _children = new();
        private readonly Dictionary<RowInfo, List<ParentChildNode>> _parents = new();

        /// <inheritdoc/>
        public ChangeSetRequest ChangeSet { get; } = changeSet ?? throw new ArgumentNullException(nameof(changeSet));

        /// <inheritdoc/>
        public IEnumerable<RowInfo> InsertList => _insertList;

        /// <inheritdoc/>
        public IEnumerable<RowInfo> UpdateList => _updateList;

        /// <inheritdoc/>
        public IEnumerable<RowInfo> DeleteList => _deleteList;

        /// <inheritdoc/>
        public IEnumerable<RowInfo> AllList => _allList;

        /// <summary>Associates submitted rows with set metadata using a composite key.</summary>
        /// <returns>A map keyed by set name and client key.</returns>
        private Dictionary<(string, string), RowInfo> GetRowsMap()
        {
            Dictionary<(string, string), RowInfo> rows = new();
            foreach (DbSet set in ChangeSet.dbSets)
            {
                if (string.IsNullOrEmpty(set.dbSetName) || !_metadata.DbSets.TryGetValue(set.dbSetName, out DbSetInfo info)
                    || info.GetEntityType() == null)
                    throw new DomainServiceException(string.Format(ErrorStrings.ERR_DB_ENTITYTYPE_INVALID, set.dbSetName));

                foreach (RowInfo row in set.rows)
                {
                    row.SetDbSetInfo(info);
                    if (!rows.TryAdd((set.dbSetName, row.clientKey), row))
                        throw new DomainServiceException($"Duplicate row '{set.dbSetName}:{row.clientKey}'.");
                }
            }
            return rows;
        }

        /// <summary>Appends a link to the row's bucket in request order.</summary>
        /// <param name="index">Lookup to populate.</param>
        /// <param name="row">Row used as the lookup key.</param>
        /// <param name="link">Association to append.</param>
        private static void Index(Dictionary<RowInfo, List<ParentChildNode>> index, RowInfo row, ParentChildNode link)
        {
            if (!index.TryGetValue(row, out var links))
                index.Add(row, links = new(1));
            links.Add(link);
        }

        /// <summary>Indexes submitted rows and links, then partitions changes by operation in dependency order.</summary>
        /// <exception cref="RIAPP.DataService.Core.Exceptions.DomainServiceException">A row key is duplicated, a relationship cannot be resolved, or a change type is invalid.</exception>
        public void Prepare()
        {
            var rows = GetRowsMap();
            foreach (TrackAssoc item in ChangeSet.trackAssocs)
            {
                if (string.IsNullOrEmpty(item.assocName) || !_metadata.Associations.TryGetValue(item.assocName, out var assoc))
                    throw new DomainServiceException($"Unknown association '{item.assocName}'.");
                RowInfo Resolve(string set, string key) => rows.TryGetValue((set, key), out var row)
                    ? row : throw new DomainServiceException($"Missing row '{set}:{key}' in association '{item.assocName}'.");

                var parent = Resolve(assoc.parentDbSetName, item.parentKey);
                var child = Resolve(assoc.childDbSetName, item.childKey);
                ParentChildNode link = new(child) { ParentRow = parent, Association = assoc };
                Index(_children, parent, link);
                Index(_parents, child, link);
            }

            foreach (DbSet dbSet in GetSortedDbSets())
            {
                foreach (RowInfo rowInfo in dbSet.rows)
                {
                    DbSetInfo dbSetInfo = rowInfo.GetDbSetInfo();
                    _allList.AddLast(rowInfo);
                    switch (rowInfo.changeType)
                    {
                        case ChangeType.Added:
                            _insertList.AddLast(rowInfo);
                            break;
                        case ChangeType.Updated:
                            _updateList.AddLast(rowInfo);
                            break;
                        case ChangeType.Deleted:
                            _deleteList.AddFirst(rowInfo);
                            break;
                        default:
                            throw new DomainServiceException(string.Format(ErrorStrings.ERR_REC_CHANGETYPE_INVALID,
                                dbSetInfo.GetEntityType().Name, rowInfo.changeType));
                    }
                }
            }
        }

        /// <summary>Orders sets by parent dependencies, including ancestors omitted from the request.</summary>
        /// <returns>Parent sets before dependents with ordinal name ordering among ready sets.</returns>
        /// <remarks>Independent sets are selected by ordinal name. Deletions use the reverse order.</remarks>
        /// <exception cref="RIAPP.DataService.Core.Exceptions.DomainServiceException">A dependency cycle prevents ordering the sets.</exception>
        public DbSet[] GetSortedDbSets()
        {
            if (sortedDbSets != null)
                return sortedDbSets;

            // Include ancestors even when the intermediate set has no changes.
            var sets = ChangeSet.dbSets.ToLookup(set => set.dbSetName, StringComparer.Ordinal);
            var parents = _metadata.Associations.Values
                .Where(a => a.parentDbSetName != a.childDbSetName)
                .ToLookup(a => a.childDbSetName, a => a.parentDbSetName, StringComparer.Ordinal);
            var pending = new Queue<string>(sets.Select(group => group.Key));
            var degrees = new Dictionary<string, int>(StringComparer.Ordinal);
            var children = new Dictionary<string, List<string>>(StringComparer.Ordinal);
            while (pending.TryDequeue(out var name))
            {
                if (!degrees.TryAdd(name, 0))
                    continue;
                foreach (string parent in parents[name].Distinct(StringComparer.Ordinal))
                {
                    if (!children.TryGetValue(parent, out var list))
                        children.Add(parent, list = []);
                    list.Add(name);
                    degrees[name]++;
                    pending.Enqueue(parent);
                }
            }

            SortedSet<string> ready = new(degrees.Keys.Where(k => degrees[k] == 0), StringComparer.Ordinal);
            List<DbSet> sorted = [];
            while (ready.Count > 0)
            {
                string name = ready.Min;
                ready.Remove(name);
                sorted.AddRange(sets[name]);
                if (children.TryGetValue(name, out var list))
                    foreach (string child in list)
                        if (--degrees[child] == 0)
                            ready.Add(child);
            }
            if (degrees.Any(pair => pair.Value > 0))
            {
                var blocked = degrees.Keys.Where(name => degrees[name] > 0).Order(StringComparer.Ordinal);
                throw new DomainServiceException($"Circular dependencies block sets: {string.Join(", ", blocked)}.");
            }
            return sortedDbSets = sorted.ToArray();
        }

        /// <inheritdoc/>
        public ParentChildNode[] GetChildren(RowInfo parent)
        {
            return _children.TryGetValue(parent, out var links) ? links.ToArray() : [];
        }

        /// <inheritdoc/>
        public ParentChildNode[] GetParents(RowInfo child)
        {
            return _parents.TryGetValue(child, out var links) ? links.ToArray() : [];
        }
    }
}