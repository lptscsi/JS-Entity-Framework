using RIAPP.DataService.Resources;
using System;
using System.Linq;

namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Resolves a registered language provider for a particular service.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="serviceProvider">Resolver for registered dependencies.</param>
    public class CodeGenFactory<TService>(IServiceProvider serviceProvider) : ICodeGenFactory<TService>
        where TService : BaseDomainService
    {
        private readonly ICodeGenConfig _codeGenConfig = (ICodeGenConfig)serviceProvider.GetService(typeof(ICodeGenConfig));

        /// <inheritdoc/>
        public ICodeGenProvider GetCodeGen(BaseDomainService dataService, string lang)
        {
            if (!IsCodeGenEnabled)
            {
                throw new InvalidOperationException(ErrorStrings.ERR_CODEGEN_DISABLED);
            }

            System.Collections.Generic.IEnumerable<ICodeGenProviderFactory<TService>> factories = dataService.ServiceContainer.GetServices<ICodeGenProviderFactory<TService>>();
            ICodeGenProviderFactory<TService> providerFactory = factories.Where(c => c.Lang == lang).FirstOrDefault();

            if (providerFactory == null)
            {
                throw new InvalidOperationException(string.Format(ErrorStrings.ERR_CODEGEN_NOT_IMPLEMENTED, lang));
            }

            return providerFactory.Create(dataService);
        }

        /// <inheritdoc/>
        public bool IsCodeGenEnabled => _codeGenConfig != null && _codeGenConfig.IsCodeGenEnabled;
    }
}