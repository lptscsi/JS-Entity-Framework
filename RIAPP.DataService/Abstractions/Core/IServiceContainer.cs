using RIAPP.DataService.Core.CodeGen;
using RIAPP.DataService.Core.Security;
using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;

namespace RIAPP.DataService.Core
{
    /// <summary>Resolves domain service dependencies within a service scope.</summary>
    public interface IServiceContainer
    {
        /// <summary>Creates an independent dependency injection scope.</summary>
        /// <returns>A child container that the caller must dispose after use.</returns>
        IServiceContainer CreateScope();

        /// <summary>Provides the underlying scoped dependency resolver.</summary>
        IServiceProvider ServiceProvider { get; }

        /// <summary>Provides the serializer used for the wire format.</summary>
        ISerializer Serializer { get; }

        /// <summary>Resolves method owners and maps changes between entities and rows.</summary>
        IServiceOperationsHelper ServiceHelper { get; }

        /// <summary>Resolves original and parent instances for submitted rows.</summary>
        IEntityVersionHelper EntityVersionHelper { get; }

        /// <summary>Converts fields and arguments according to their metadata.</summary>
        IDataHelper DataHelper { get; }

        /// <summary>Converts scalar values between CLR and wire representations.</summary>
        IValueConverter ValueConverter { get; }

        /// <summary>Evaluates permissions for the active principal.</summary>
        IAuthorizer Authorizer { get; }

        /// <summary>Selects source generators registered for this service.</summary>
        ICodeGenFactory CodeGenFactory { get; }

        /// <summary>Creates the pipeline that processes change sets.</summary>
        ICRUDOperationsUseCaseFactory CRUDOperationsUseCaseFactory { get; }

        /// <summary>Creates the pipeline that processes read requests.</summary>
        IQueryOperationsUseCaseFactory QueryOperationsUseCaseFactory { get; }

        /// <summary>Creates the pipeline that reloads individual rows.</summary>
        IRefreshOperationsUseCaseFactory RefreshOperationsUseCaseFactory { get; }

        /// <summary>Creates the pipeline that invokes exposed methods.</summary>
        IInvokeOperationsUseCaseFactory InvokeOperationsUseCaseFactory { get; }

        /// <summary>Resolves an optional dependency by runtime type.</summary>
        /// <param name="serviceType">Service type to resolve.</param>
        /// <returns>The service instance or null if unregistered.</returns>
        object GetService(Type serviceType);

        /// <summary>Resolves an optional dependency by generic type.</summary>
        /// <typeparam name="T">Service type to resolve.</typeparam>
        /// <returns>The service instance or the default value if unregistered.</returns>
        T GetService<T>();

        /// <summary>Resolves a mandatory dependency.</summary>
        /// <typeparam name="T">Service type to resolve.</typeparam>
        /// <returns>The registered service.</returns>
        /// <exception cref="System.InvalidOperationException">The service type is not registered.</exception>
        T GetRequiredService<T>();

        /// <summary>Enumerates registrations for the specified runtime type.</summary>
        /// <param name="serviceType">Service type to resolve.</param>
        /// <returns>All matching instances.</returns>
        IEnumerable<object> GetServices(Type serviceType);

        /// <summary>Enumerates registrations for the requested type.</summary>
        /// <typeparam name="T">Service type to resolve.</typeparam>
        /// <returns>All matching instances.</returns>
        IEnumerable<T> GetServices<T>();
    }

    /// <summary>Carries dependencies for one domain service type.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IServiceContainer<TService> : IServiceContainer
        where TService : BaseDomainService
    {
        /// <summary>Creates a scope retaining the same service type.</summary>
        /// <returns>A child container to dispose after use.</returns>
        new IServiceContainer<TService> CreateScope();
    }
}