namespace RIAPP.DataService.Core.Types
{
    /// <summary>Associates a refresh request with its resolved set.</summary>
    public static class RefreshInfoEx
    {
        /// <summary>Retrieves the set selected for row refresh.</summary>
        /// <param name="refreshInfo">Refresh request carrying the metadata.</param>
        /// <returns>The resolved set or null before binding.</returns>
        public static DbSetInfo GetDbSetInfo(this RefreshRequest refreshInfo)
        {
            return refreshInfo._dbSetInfo;
        }

        /// <summary>Attaches the resolved set to the refresh request.</summary>
        /// <param name="refreshInfo">Refresh request carrying the metadata.</param>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        public static void SetDbSetInfo(this RefreshRequest refreshInfo, DbSetInfo dbSetInfo)
        {
            refreshInfo._dbSetInfo = dbSetInfo;
        }
    }
}