namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Selects a source generator by output language.</summary>
    public interface ICodeGenFactory
    {
        /// <summary>Indicates whether generation is enabled for this service.</summary>
        bool IsCodeGenEnabled { get; }

        /// <summary>Resolves a generator for the requested service and language.</summary>
        /// <param name="dataService">Domain service handling the request.</param>
        /// <param name="lang">Language identifier used for provider selection.</param>
        /// <returns>The provider bound to the supplied service.</returns>
        /// <exception cref="System.InvalidOperationException">Generation is disabled or no provider supports the language.</exception>
        ICodeGenProvider GetCodeGen(BaseDomainService dataService, string lang);
    }

    /// <summary>Scopes generator resolution to one domain service.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface ICodeGenFactory<TService> : ICodeGenFactory
        where TService : BaseDomainService
    {
    }
}