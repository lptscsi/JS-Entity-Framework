namespace RIAPP.DataService.Utils.Extensions
{
    /// <summary>Provides lookups for string-keyed property bags.</summary>
    public static class DictionaryEx
    {
        /// <summary>Looks up an object and casts it to the requested type.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dic">Values for template substitutions.</param>
        /// <param name="key">Key identifying the requested group.</param>
        /// <returns>The typed value or null for a missing key.</returns>
        public static T Get<T>(this System.Collections.Generic.IDictionary<string, object> dic, string key)
        {
            if (!dic.TryGetValue(key, out object obj))
            {
                return (T)(object)null;
            }
            return (T)obj;
        }

        /// <summary>Looks up a value in a typed dictionary.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="dic">Values for template substitutions.</param>
        /// <param name="key">Key identifying the requested group.</param>
        /// <returns>The associated value or null for a missing key.</returns>
        public static T Get<T>(this System.Collections.Generic.IDictionary<string, T> dic, string key)
            where T : class
        {
            if (!dic.TryGetValue(key, out T obj))
            {
                return (T)(object)null;
            }
            return obj;
        }
    }
}