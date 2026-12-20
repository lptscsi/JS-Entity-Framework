namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Supplies schema definitions and resolved runtime metadata.</summary>
    public interface IMetaDataProvider
    {
        /// <summary>Retrieves the initialized service model.</summary>
        /// <returns>The runtime sets, associations and callable methods.</returns>
        RunTimeMetadata GetMetadata();
        /// <summary>Builds the schema used for service initialization or code generation.</summary>
        /// <param name="isDraft">True to request a draft schema for generation.</param>
        /// <returns>The requested design-time model.</returns>
        DesignTimeMetadata GetDesignTimeMetadata(bool isDraft);
    }
}
