using RIAPP.DataService.Core.Metadata;

namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Provides shared state for C# source generation.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="owner">Domain service supplying the schema.</param>
    /// <param name="lang">Language identifier used for provider selection.</param>
    public abstract class BaseCsharpProvider<TService>(IMetaDataProvider owner, string lang) : ICodeGenProvider<TService>
         where TService : BaseDomainService
    {
        /// <inheritdoc/>
        public string Lang
        {
            get;
        } = lang;

        /// <inheritdoc/>
        public IMetaDataProvider Owner { get; } = owner;

        /// <inheritdoc/>
        public abstract string GenerateScript(string comment = null, bool isDraft = false);
    }
}
