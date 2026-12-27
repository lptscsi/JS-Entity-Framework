using Microsoft.Extensions.DependencyInjection.Extensions;
using System;

namespace RIAPP.DataService.Core.Config
{
    /// <summary>Customizes the registrations used by a domain service.</summary>
    public static class ServiceOptionsEx
    {
        /// <summary>Removes all descriptors for the requested generic service type.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <returns>The same options for further configuration.</returns>
        public static IServiceOptions RemoveAll<T>(this IServiceOptions serviceOptions)
        {
            serviceOptions.Services.RemoveAll<T>();
            return serviceOptions;
        }

        /// <summary>Removes all descriptors for the specified runtime service type.</summary>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="serviceType">Service type to resolve.</param>
        /// <returns>The same options for further configuration.</returns>
        public static IServiceOptions RemoveAll(this IServiceOptions serviceOptions, Type serviceType)
        {
            serviceOptions.Services.RemoveAll(serviceType);
            return serviceOptions;
        }

        /// <summary>Registers a typed factory to provide a service instance once per scope.</summary>
        /// <typeparam name="TService">Service contract to register.</typeparam>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="implementationFactory">Factory invoked with the resolving service provider.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddScoped<TService>(this IServiceOptions serviceOptions, Func<IServiceProvider, TService> implementationFactory, bool replaceExisting = false)
            where TService : class
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll<TService>();
            }
            serviceOptions.Services.TryAddScoped<TService>(implementationFactory);
        }

        /// <summary>Registers the specified implementation type to provide a service instance once per scope.</summary>
        /// <typeparam name="TService">Service contract to register.</typeparam>
        /// <typeparam name="TImplementation">Concrete implementation registered with the container.</typeparam>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddScoped<TService, TImplementation>(this IServiceOptions serviceOptions, bool replaceExisting = false)
            where TService : class
            where TImplementation : class, TService
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll<TService>();
            }
            serviceOptions.Services.TryAddScoped<TService, TImplementation>();
        }

        /// <summary>Registers a factory for a runtime contract to provide a service instance once per scope.</summary>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="service">Service contract type.</param>
        /// <param name="implementationFactory">Factory invoked with the resolving service provider.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddScoped(this IServiceOptions serviceOptions, Type service, Func<IServiceProvider, object> implementationFactory, bool replaceExisting = false)
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll(service);
            }
            serviceOptions.Services.TryAddScoped(service, implementationFactory);
        }

        /// <summary>Registers the concrete service itself to provide a service instance once per scope.</summary>
        /// <typeparam name="TService">Service contract to register.</typeparam>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddScoped<TService>(this IServiceOptions serviceOptions, bool replaceExisting = false)
            where TService : class
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll<TService>();
            }
            serviceOptions.Services.TryAddScoped<TService>();
        }

        /// <summary>Registers the supplied runtime type itself to provide a service instance once per scope.</summary>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="service">Service contract type.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddScoped(this IServiceOptions serviceOptions, Type service, bool replaceExisting = false)
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll(service);
            }
            serviceOptions.Services.TryAddScoped(service);
        }

        /// <summary>Registers the runtime implementation type to provide a service instance once per scope.</summary>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="service">Service contract type.</param>
        /// <param name="implementationType">Concrete type implementing the service.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddScoped(this IServiceOptions serviceOptions, Type service, Type implementationType, bool replaceExisting = false)
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll(service);
            }
            serviceOptions.Services.TryAddScoped(service, implementationType);
        }

        /// <summary>Registers a typed factory to provide a service instance once per service provider.</summary>
        /// <typeparam name="TService">Service contract to register.</typeparam>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="implementationFactory">Factory invoked with the resolving service provider.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddSingleton<TService>(this IServiceOptions serviceOptions, Func<IServiceProvider, TService> implementationFactory, bool replaceExisting = false)
            where TService : class
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll<TService>();
            }
            serviceOptions.Services.TryAddSingleton<TService>(implementationFactory);
        }

        /// <summary>Registers the specified implementation type to provide a service instance once per service provider.</summary>
        /// <typeparam name="TService">Service contract to register.</typeparam>
        /// <typeparam name="TImplementation">Concrete implementation registered with the container.</typeparam>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddSingleton<TService, TImplementation>(this IServiceOptions serviceOptions, bool replaceExisting = false)
            where TService : class
            where TImplementation : class, TService
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll<TService>();
            }
            serviceOptions.Services.TryAddSingleton<TService, TImplementation>();
        }

        /// <summary>Registers a factory for a runtime contract to provide a service instance once per service provider.</summary>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="service">Service contract type.</param>
        /// <param name="implementationFactory">Factory invoked with the resolving service provider.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddSingleton(this IServiceOptions serviceOptions, Type service, Func<IServiceProvider, object> implementationFactory, bool replaceExisting = false)
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll(service);
            }
            serviceOptions.Services.TryAddSingleton(service, implementationFactory);
        }

        /// <summary>Registers the concrete service itself to provide a service instance once per service provider.</summary>
        /// <typeparam name="TService">Service contract to register.</typeparam>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddSingleton<TService>(this IServiceOptions serviceOptions, bool replaceExisting = false)
            where TService : class
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll<TService>();
            }
            serviceOptions.Services.TryAddSingleton<TService>();
        }

        /// <summary>Registers the supplied runtime type itself to provide a service instance once per service provider.</summary>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="service">Service contract type.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddSingleton(this IServiceOptions serviceOptions, Type service, bool replaceExisting = false)
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll(service);
            }
            serviceOptions.Services.TryAddSingleton(service);
        }

        /// <summary>Registers the runtime implementation type to provide a service instance once per service provider.</summary>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="service">Service contract type.</param>
        /// <param name="implementationType">Concrete type implementing the service.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddSingleton(this IServiceOptions serviceOptions, Type service, Type implementationType, bool replaceExisting = false)
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll(service);
            }
            serviceOptions.Services.TryAddSingleton(service, implementationType);
        }


        /// <summary>Registers a typed factory to provide a service instance on every resolution.</summary>
        /// <typeparam name="TService">Service contract to register.</typeparam>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="implementationFactory">Factory invoked with the resolving service provider.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddTransient<TService>(this IServiceOptions serviceOptions, Func<IServiceProvider, TService> implementationFactory, bool replaceExisting = false)
            where TService : class
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll<TService>();
            }
            serviceOptions.Services.TryAddTransient<TService>(implementationFactory);
        }

        /// <summary>Registers the specified implementation type to provide a service instance on every resolution.</summary>
        /// <typeparam name="TService">Service contract to register.</typeparam>
        /// <typeparam name="TImplementation">Concrete implementation registered with the container.</typeparam>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddTransient<TService, TImplementation>(this IServiceOptions serviceOptions, bool replaceExisting = false)
            where TService : class
            where TImplementation : class, TService
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll<TService>();
            }
            serviceOptions.Services.TryAddTransient<TService, TImplementation>();
        }

        /// <summary>Registers a factory for a runtime contract to provide a service instance on every resolution.</summary>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="service">Service contract type.</param>
        /// <param name="implementationFactory">Factory invoked with the resolving service provider.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddTransient(this IServiceOptions serviceOptions, Type service, Func<IServiceProvider, object> implementationFactory, bool replaceExisting = false)
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll(service);
            }
            serviceOptions.Services.TryAddTransient(service, implementationFactory);
        }

        /// <summary>Registers the concrete service itself to provide a service instance on every resolution.</summary>
        /// <typeparam name="TService">Service contract to register.</typeparam>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddTransient<TService>(this IServiceOptions serviceOptions, bool replaceExisting = false)
            where TService : class
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll<TService>();
            }
            serviceOptions.Services.TryAddTransient<TService>();
        }

        /// <summary>Registers the supplied runtime type itself to provide a service instance on every resolution.</summary>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="service">Service contract type.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddTransient(this IServiceOptions serviceOptions, Type service, bool replaceExisting = false)
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll(service);
            }
            serviceOptions.Services.TryAddTransient(service);
        }

        /// <summary>Registers the runtime implementation type to provide a service instance on every resolution.</summary>
        /// <param name="serviceOptions">Service registrations to customize.</param>
        /// <param name="service">Service contract type.</param>
        /// <param name="implementationType">Concrete type implementing the service.</param>
        /// <param name="replaceExisting">True to replace prior registrations, false to keep an existing registration.</param>
        public static void TryAddTransient(this IServiceOptions serviceOptions, Type service, Type implementationType, bool replaceExisting = false)
        {
            if (replaceExisting)
            {
                serviceOptions.RemoveAll(service);
            }
            serviceOptions.Services.TryAddTransient(service, implementationType);
        }

    }
}