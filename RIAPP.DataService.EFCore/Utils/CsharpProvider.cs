using Microsoft.EntityFrameworkCore;
using RIAPP.DataService.Core;
using RIAPP.DataService.Core.CodeGen;

namespace RIAPP.DataService.EFCore.Utils
{
    /// <summary>Generates C# data service methods for sets exposed by an EF Core context.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <typeparam name="TDB">EF Core context used by the domain service.</typeparam>
    public class CsharpProvider<TService, TDB> : BaseCsharpProvider<TService>
        where TService : EFDomainService<TDB>
        where TDB : DbContext
    {
        private readonly TDB _db;

        /// <summary>Binds the generator to the owning service and its context.</summary>
        /// <param name="owner">Domain service supplying the schema.</param>
        /// <param name="lang">Language identifier used for provider selection.</param>
        public CsharpProvider(TService owner, string lang) :
            base(owner, lang)
        {
            _db = owner.DB;
        }

        /// <summary>Generates method source from the current runtime metadata.</summary>
        /// <param name="comment">Reserved by the provider contract and ignored here.</param>
        /// <param name="isDraft">Reserved by the provider contract and ignored here.</param>
        /// <returns>C# method declarations for matching context sets.</returns>
        public override string GenerateScript(string comment = null, bool isDraft = false)
        {
            Core.Metadata.RunTimeMetadata metadata = Owner.GetMetadata();
            return DataServiceMethodsHelper.CreateMethods(metadata, _db);
        }
    }

    /// <summary>Creates C# method generators for EF Core domain services.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <typeparam name="TDB">EF Core context used by the domain service.</typeparam>
    public class CsharpProviderFactory<TService, TDB> : ICodeGenProviderFactory<TService>
         where TService : EFDomainService<TDB>
         where TDB : DbContext
    {
        /// <summary>Binds a generator to the supplied base service after casting it to <typeparamref name="TService"/>.</summary>
        /// <param name="owner">Domain service supplying the schema.</param>
        /// <returns>A generator using the service context.</returns>
        /// <exception cref="System.InvalidCastException">The owner is incompatible with the configured service type.</exception>
        public ICodeGenProvider Create(BaseDomainService owner)
        {
            return Create((TService)owner);
        }

        /// <summary>Creates a generator for the typed service.</summary>
        /// <param name="owner">Domain service supplying the schema.</param>
        /// <returns>A C# generator bound to the supplied service.</returns>
        public ICodeGenProvider<TService> Create(TService owner)
        {
            return new CsharpProvider<TService, TDB>(owner, Lang);
        }

        /// <summary>Gets the provider identifier <c>csharp</c>.</summary>
        public string Lang => "csharp";
    }
}
