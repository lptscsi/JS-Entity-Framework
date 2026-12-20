namespace RIAPP.DataService.Core.Types
{
    /// <summary>Associates a read request with its resolved set.</summary>
    public static class QueryRequestEx
    {
        /// <summary>Retrieves the set selected during query preparation.</summary>
        /// <param name="query">Query request carrying the metadata.</param>
        /// <returns>The resolved set or null before binding.</returns>
        public static DbSetInfo GetDbSetInfo(this QueryRequest query)
        {
            return query._dbSetInfo;
        }

        /// <summary>Attaches the resolved set to the read request.</summary>
        /// <param name="query">Query request carrying the metadata.</param>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        public static void SetDbSetInfo(this QueryRequest query, DbSetInfo dbSetInfo)
        {
            query._dbSetInfo = dbSetInfo;
        }
    }
}