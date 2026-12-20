namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Creates language-specific generators bound to a service.</summary>
    public interface ICodeGenProviderFactory
    {
        /// <summary>Binds a generator to the service supplying the schema.</summary>
        /// <param name="owner">Domain service supplying the schema.</param>
        /// <returns>A generator for the factory's language.</returns>
        ICodeGenProvider Create(BaseDomainService owner);

        /// <summary>Identifies the language handled by this factory.</summary>
        string Lang
        {
            get;
        }
    }

    /// <summary>Restricts generator creation to a particular service type.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface ICodeGenProviderFactory<TService> : ICodeGenProviderFactory
        where TService : BaseDomainService
    {
        /// <summary>Creates a strongly typed generator for the supplied service.</summary>
        /// <param name="owner">Domain service supplying the schema.</param>
        /// <returns>The bound source generator.</returns>
        ICodeGenProvider<TService> Create(TService owner);
    }
}