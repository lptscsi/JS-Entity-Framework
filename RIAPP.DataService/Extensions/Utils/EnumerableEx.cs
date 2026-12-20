using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Linq;
using System.Reflection;

namespace RIAPP.DataService.Utils.Extensions
{
    /// <summary>Materializes sequences whose element type is known only at runtime.</summary>
    public static class EnumerableEx
    {
        private static readonly ConcurrentDictionary<Type, Func<IEnumerable, IEnumerable>> _cacheToArray = new();

        /// <summary>Creates a strongly typed array from an untyped sequence.</summary>
        /// <param name="list">Sequence to materialize.</param>
        /// <param name="elementType">CLR type of the sequence elements.</param>
        /// <returns>An array of the specified element type.</returns>
        public static IEnumerable ToArray(this IEnumerable list, Type elementType)
        {
            Func<IEnumerable, IEnumerable> del = _cacheToArray.GetOrAdd(elementType, Internal.GetToArrayDelegate);
            return del(list);
        }

        private static class Internal
        {
            private static readonly MethodInfo ToArrayDelegateMI = typeof(Internal).GetMethod(nameof(Internal._GetToArrayDelegate), BindingFlags.Public | BindingFlags.Static);

            /// <summary>Resolves an array conversion delegate for the supplied type.</summary>
            /// <param name="type">CLR type to inspect.</param>
            /// <returns>The closed conversion delegate.</returns>
            public static Func<IEnumerable, IEnumerable> GetToArrayDelegate(Type type)
            {
                MethodInfo miConstructed = ToArrayDelegateMI.MakeGenericMethod(type);
                return (Func<IEnumerable, IEnumerable>)miConstructed.Invoke(null, null);
            }

            /// <summary>Creates a delegate that materializes a typed array.</summary>
            /// <typeparam name="T">Requested model type.</typeparam>
            /// <returns>The conversion function for this element type.</returns>
            public static Func<IEnumerable, IEnumerable> _GetToArrayDelegate<T>()
            {
                return delegate (IEnumerable list)
                {
                    return list.Cast<T>().ToArray();
                };
            }
        }
    }
}