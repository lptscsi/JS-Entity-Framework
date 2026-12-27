using System.Collections.Generic;

namespace RIAPP.DataService.Utils
{
    /// <summary>Associates each key with a collection of values.</summary>
    /// <typeparam name="K">Type used to group values.</typeparam>
    /// <typeparam name="V">Type of each value in a group.</typeparam>
    public interface IMultiMap<K, V>
    {
        /// <summary>Gets the values associated with a key, or an empty sequence if absent.</summary>
        /// <param name="key">Key identifying the requested group.</param>
        IEnumerable<V> this[K key] { get; }

        /// <summary>Enumerates the registered keys.</summary>
        IEnumerable<K> Keys { get; }
        /// <summary>Enumerates distinct values across all keys.</summary>
        IEnumerable<V> Values { get; }

        /// <summary>Indicates whether the map has been sealed against further additions.</summary>
        bool IsReadOnly { get; }

        /// <summary>Adds a value under a key.</summary>
        /// <param name="key">Key identifying the requested group.</param>
        /// <param name="value">Value to add to the group.</param>
        /// <returns>True when the collection accepted the value.</returns>
        /// <exception cref="System.InvalidOperationException">The map is read-only.</exception>
        bool Add(K key, V value);

        /// <summary>Prevents subsequent additions to the map.</summary>
        void MakeReadOnly();
    }
}