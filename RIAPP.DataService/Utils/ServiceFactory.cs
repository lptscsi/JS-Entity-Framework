using RIAPP.DataService.Core;
using System;
using System.Collections.Generic;

namespace RIAPP.DataService.Utils
{
    /// <summary>Resolves service instances by runtime type.</summary>
    public interface IServiceFactory
    {
        /// <summary>Obtains an instance from the configured resolver.</summary>
        /// <param name="serviceType">Service type to resolve.</param>
        /// <returns>The instance returned by the factory.</returns>
        object GetInstance(Type serviceType);
    }

    /// <summary>Identifies a resolver for a particular service type.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IServiceFactory<TService> : IServiceFactory
         where TService : BaseDomainService
    {
    }

    /// <summary>Provides typed access to a service factory.</summary>
    public static class ServiceFactoryExtensions
    {
        /// <summary>Resolves one service and casts it to the requested type.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="factory">Factory for the requested instance.</param>
        /// <returns>The resolved instance.</returns>
        public static T GetInstance<T>(this IServiceFactory factory)
        {
            return (T)factory.GetInstance(typeof(T));
        }

        /// <summary>Resolves all registrations for a service type.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="factory">Factory for the requested instance.</param>
        /// <returns>The matching service sequence.</returns>
        public static IEnumerable<T> GetInstances<T>(this IServiceFactory factory)
        {
            return (IEnumerable<T>)factory.GetInstance(typeof(IEnumerable<T>));
        }
    }
}