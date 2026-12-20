namespace RIAPP.DataService.Core.Types
{
    /// <summary>Looks up registered sets through a service component.</summary>
    public static class DataServiceEx
    {
        /// <summary>Finds a set by its metadata name.</summary>
        /// <param name="component">Service component requesting the operation.</param>
        /// <param name="name">Name used to identify the declaration.</param>
        /// <returns>The registered set definition.</returns>
        public static DbSetInfo GetSetInfoByName(this IDataServiceComponent component, string name)
        {
            Metadata.RunTimeMetadata metadata = component.DataService.GetMetadata();
            return metadata.DbSets[name];
        }
    }
}