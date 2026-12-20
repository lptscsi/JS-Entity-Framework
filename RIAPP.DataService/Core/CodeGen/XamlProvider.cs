using RIAPP.DataService.Core.Metadata;

namespace RIAPP.DataService.Core.CodeGen
{

    /// <summary>Serializes the service schema as XAML for editing or review.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="owner">Domain service supplying the schema.</param>
    /// <param name="lang">Language identifier used for provider selection.</param>
    public class XamlProvider<TService>(IMetaDataProvider owner, string lang) : ICodeGenProvider<TService>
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
        public virtual string GenerateScript(string comment = null, bool isDraft = false)
        {
            DesignTimeMetadata metadata = Owner.GetDesignTimeMetadata(isDraft);
            return metadata.ToXML();
        }
    }

    /// <summary>Provides XAML schema generators for domain services.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class XamlProviderFactory<TService> : ICodeGenProviderFactory<TService>
         where TService : BaseDomainService
    {
        /// <inheritdoc/>
        public ICodeGenProvider Create(BaseDomainService owner)
        {
            return Create((TService)owner);
        }

        /// <inheritdoc/>
        public ICodeGenProvider<TService> Create(TService owner)
        {
            return new XamlProvider<TService>(owner, Lang);
        }

        /// <inheritdoc/>
        public string Lang => "xaml";
    }
}
