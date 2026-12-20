using Microsoft.Extensions.DependencyInjection;
using System;
using System.Linq;


namespace RIAPP.DataService.Utils.Extensions
{
    /// <summary>Replaces registered services in a dependency collection.</summary>
    public static class ServiceCollectionEx
    {
        /// <summary>Removes a registration for the requested service.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="services">Service registrations to extend.</param>
        /// <returns>True when a descriptor was removed.</returns>
        public static bool RemoveService<TService>(this IServiceCollection services)
           where TService : class
        {
            ServiceDescriptor[] toRemove = [.. services.Where(sd => sd.ServiceType == typeof(TService))];
            Array.ForEach(toRemove, sd => services.Remove(sd));
            return toRemove.Length > 0;
        }

        /// <summary>Replaces the registration with an existing singleton instance.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="services">Service registrations to extend.</param>
        /// <param name="instance">Object to inspect.</param>
        public static void ReplaceSingleton<TService>(this IServiceCollection services, TService instance)
          where TService : class
        {
            services.RemoveService<TService>();
            services.AddSingleton<TService>(instance);
        }

        /// <summary>Replaces the registration with a singleton implementation type.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <typeparam name="TImplementation">Concrete implementation registered with the container.</typeparam>
        /// <param name="services">Service registrations to extend.</param>
        public static void ReplaceSingleton<TService, TImplementation>(this IServiceCollection services)
          where TService : class
          where TImplementation : class, TService
        {
            services.RemoveService<TService>();
            services.AddSingleton<TService, TImplementation>();
        }
    }
}
