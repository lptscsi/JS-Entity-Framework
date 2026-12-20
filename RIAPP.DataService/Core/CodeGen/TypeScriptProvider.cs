using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;
using System.Linq;

namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Generates TypeScript client code from service metadata.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="owner">Domain service supplying the schema.</param>
    /// <param name="serializer">Serializer used for client payloads.</param>
    /// <param name="dataHelper">Field and argument conversion service.</param>
    /// <param name="valueConverter">Converter used to map scalar types.</param>
    /// <param name="lang">Language identifier used for provider selection.</param>
    /// <param name="jriappImportPath">Module specifier for the jRIApp client runtime.</param>
    /// <param name="clientTypes">Additional CLR types to expose in client code.</param>
    public class TypeScriptProvider<TService>(
        IMetaDataProvider owner,
        ISerializer serializer,
        IDataHelper dataHelper,
        IValueConverter valueConverter,
        string lang,
        string jriappImportPath,
        Func<IEnumerable<Type>> clientTypes) : ICodeGenProvider<TService>
         where TService : BaseDomainService
    {
        private readonly Func<IEnumerable<Type>> _clientTypes = clientTypes ?? (() => Enumerable.Empty<Type>());
        private readonly ISerializer _serializer = serializer ?? throw new ArgumentNullException(nameof(serializer));
        private readonly IDataHelper _dataHelper = dataHelper ?? throw new ArgumentNullException(nameof(dataHelper));
        private readonly IValueConverter _valueConverter = valueConverter ?? throw new ArgumentNullException(nameof(valueConverter));

        /// <inheritdoc/>
        public string Lang => lang;

        /// <summary>Generate complex properties for the Proxy-capable jRIApp runtime.</summary>
        public bool UseComplexPropertyProxies { get; init; }

        /// <inheritdoc/>
        public IMetaDataProvider Owner { get; } = owner ?? throw new ArgumentNullException(nameof(owner));

        /// <inheritdoc/>
        public virtual string GenerateScript(string comment = null, bool isDraft = false)
        {
            RunTimeMetadata metadata = Owner.GetMetadata();
            TypeScriptHelper helper = new(
                _serializer,
                _dataHelper,
                _valueConverter,
                metadata,
                jriappImportPath,
                _clientTypes()
            ) { UseComplexPropertyProxies = UseComplexPropertyProxies };
            return helper.CreateTypeScript(comment);
        }
    }

    /// <summary>Creates TypeScript providers with the configured imports and client types.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="serviceContainer">Dependencies for the current domain service.</param>
    /// <param name="jriappImportPath">Module specifier for the jRIApp client runtime.</param>
    /// <param name="clientTypes">Additional CLR types to expose in client code.</param>
    public class TypeScriptProviderFactory<TService>(
        IServiceContainer<TService> serviceContainer,
        string jriappImportPath,
        Func<IEnumerable<Type>> clientTypes = null
        ) : ICodeGenProviderFactory<TService>
         where TService : BaseDomainService
    {
        private readonly IServiceContainer<TService> _serviceContainer = serviceContainer ?? throw new ArgumentNullException(nameof(serviceContainer));

        /// <inheritdoc/>
        public ICodeGenProvider Create(BaseDomainService owner)
        {
            return Create((TService)owner);
        }

        /// <inheritdoc/>
        public ICodeGenProvider<TService> Create(TService owner)
        {
            return new TypeScriptProvider<TService>(
                owner,
                _serviceContainer.Serializer,
                _serviceContainer.GetDataHelper(),
                _serviceContainer.GetValueConverter(),
                Lang,
                JriappImportPath,
                clientTypes) { UseComplexPropertyProxies = UseComplexPropertyProxies };
        }

        /// <inheritdoc/>
        public string Lang => "ts";

        /// <summary>Specifies the module path for the jRIApp runtime import.</summary>
        public string JriappImportPath => jriappImportPath;

        /// <summary>Generate complex properties for the Proxy-capable jRIApp runtime.</summary>
        public bool UseComplexPropertyProxies { get; init; }
    }
}
