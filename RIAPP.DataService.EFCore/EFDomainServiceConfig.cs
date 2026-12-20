using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using RIAPP.DataService.Core.CodeGen;
using RIAPP.DataService.Core.Config;
using RIAPP.DataService.EFCore;
using RIAPP.DataService.EFCore.Utils;
using System;

namespace RIAppDemo.BLL.DataServices.Config
{
    /// <summary>Registers EF Core integration for domain services.</summary>
    public static class EFDomainServiceConfig
    {
        /// <summary>Registers the domain service and its scoped C# provider factory.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <typeparam name="TDB">EF Core context used by the domain service.</typeparam>
        /// <param name="services">Service registrations to extend.</param>
        /// <param name="configure">Callback that configures the service.</param>
        public static void AddEFDomainService<TService, TDB>(this IServiceCollection services,
           Action<ServiceOptions> configure)
             where TService : EFDomainService<TDB>
             where TDB : DbContext
        {
            services.AddDomainService<TService>((options) =>
            {
                configure?.Invoke(options);
            });

            services.AddScoped<ICodeGenProviderFactory<TService>>((sp) =>
            {
                return new CsharpProviderFactory<TService, TDB>();
            });
        }
    }
}
