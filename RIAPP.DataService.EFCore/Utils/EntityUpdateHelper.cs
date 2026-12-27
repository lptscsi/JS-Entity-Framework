using Microsoft.EntityFrameworkCore.ChangeTracking;
using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Metadata;

namespace RIAPP.DataService.EFCore.Utils
{
    /// <summary>Copies values across tracked roots and their owned references.</summary>
    public static class EntityUpdateHelper
    {
        /// <summary>Visits the root and each reachable owned reference once with the corresponding source object.</summary>
        /// <param name="entry">Tracked root entry.</param>
        /// <param name="entity">Source object corresponding to the root entry.</param>
        /// <param name="setValuesAction">Callback receiving each tracked entry and its matching source object.</param>
        public static void _SetRootValues(EntityEntry entry, object entity, Action<EntityEntry, object> setValuesAction)
        {
            Queue<(EntityEntry Entry, object Values)> pending = new();
            HashSet<object> visited = new(ReferenceEqualityComparer.Instance);
            pending.Enqueue((entry, entity));
            while (pending.TryDequeue(out var pair))
            {
                if (!visited.Add(pair.Entry.Entity))
                    continue;

                setValuesAction(pair.Entry, pair.Values);
                foreach (var reference in pair.Entry.References)
                {
                    if (reference.Metadata is not INavigation navigation
                        || !navigation.ForeignKey.IsOwnership || navigation.IsOnDependent
                        || reference.TargetEntry is not { } target)
                        continue;

                    var values = navigation.PropertyInfo != null
                        ? navigation.PropertyInfo.GetValue(pair.Values)
                        : navigation.FieldInfo?.GetValue(pair.Values);
                    if (values != null)
                        pending.Enqueue((target, values));
                }
            }
        }

        /// <summary>Copies original values into tracked entries without assigning current property values.</summary>
        /// <param name="entry">Tracked root entry.</param>
        /// <param name="origValues">Original object graph to copy from.</param>
        /// <remarks>Each tracked object is visited once. Missing source or tracked references are skipped. Collections and inverse navigations are excluded.</remarks>
        public static void SetOriginalValues(this EntityEntry entry, object origValues)
        {
            _SetRootValues(entry, origValues, (target, values) => target.OriginalValues.SetValues(values));
        }
    }
}
