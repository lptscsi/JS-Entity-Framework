using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;

namespace RIAPP.DataService.Utils
{
    /// <summary>Groups multiple values under each key and supports sealing the map against additions.</summary>
    /// <typeparam name="K">Type used to group values.</typeparam>
    /// <typeparam name="V">Type of each value in a group.</typeparam>
    public class MultiMap<K, V> : IMultiMap<K, V>
    {
        private readonly ConcurrentDictionary<K, IEnumerable<V>> _dictionary =
            new();

        private volatile bool _isReadOnly;

        /// <inheritdoc/>
        public bool Add(K key, V value)
        {
            lock (_dictionary)
            {
                if (_isReadOnly)
                {
                    throw new InvalidOperationException("The MultyMap is ReadOnly");
                }

                IProducerConsumerCollection<V> list = GetListByKey(key) as IProducerConsumerCollection<V>;
                if (list == null)
                {
                    throw new InvalidOperationException("The MultyMap is ReadOnly");
                }

                return list.TryAdd(value);
            }
        }

        /// <inheritdoc/>
        public IEnumerable<K> Keys => _dictionary.Keys;

        /// <inheritdoc/>
        public IEnumerable<V> Values
        {
            get
            {
                ICollection<IEnumerable<V>> lists = _dictionary.Values;
                List<V> res = [];
                foreach (IEnumerable<V> list in lists)
                {
                    foreach (V val in list)
                    {
                        res.Add(val);
                    }
                }
                return res.Distinct<V>();
            }
        }


        /// <inheritdoc/>
        public IEnumerable<V> this[K key] => GetListByKey(key);

        /// <inheritdoc/>
        public void MakeReadOnly()
        {
            if (_isReadOnly)
            {
                return;
            }

            lock (_dictionary)
            {
                if (_isReadOnly)
                {
                    return;
                }

                _isReadOnly = true;
                List<K> keys = [.. Keys];
                keys.ForEach(k =>
                {
                    V[] vals = [.. _dictionary[k]];
                    _dictionary[k] = vals;
                });
            }
        }

        /// <inheritdoc/>
        public bool IsReadOnly => _isReadOnly;


        /// <summary>Allocates a collection for a newly encountered key.</summary>
        /// <param name="key">Key for which the new collection is allocated.</param>
        /// <returns>An empty concurrent bag with no ordering guarantee.</returns>
        private static IEnumerable<V> ListFactory(K key)
        {
            return new ConcurrentBag<V>();
        }

        /// <summary>Resolves the backing collection for a key while respecting read-only state.</summary>
        /// <param name="key">Key identifying the requested group.</param>
        /// <returns>The stored values or an empty collection.</returns>
        private IEnumerable<V> GetListByKey(K key)
        {
            if (_isReadOnly)
            {
                if (_dictionary.TryGetValue(key, out IEnumerable<V> val))
                {
                    return val;
                }

                return new V[0];
            }
            return _dictionary.GetOrAdd(key, ListFactory);
        }
    }
}