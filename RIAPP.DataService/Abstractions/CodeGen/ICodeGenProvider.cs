using RIAPP.DataService.Core.Metadata;

namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Produces source code from domain service metadata.</summary>
    public interface ICodeGenProvider
    {
        /// <summary>Renders a source file using the requested metadata model.</summary>
        /// <param name="comment">Optional comment to include in generated source.</param>
        /// <param name="isDraft">True to request a draft schema for generation.</param>
        /// <returns>The complete generated source text.</returns>
        string GenerateScript(string comment, bool isDraft);

        /// <summary>Identifies the output language used to select this provider.</summary>
        string Lang
        {
            get;
        }
    }

    /// <summary>Exposes the service whose schema supplies the generated types.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface ICodeGenProvider<TService> : ICodeGenProvider
            where TService : BaseDomainService
    {
        /// <summary>Provides the instance from which metadata is read.</summary>
        IMetaDataProvider Owner { get; }
    }
}
