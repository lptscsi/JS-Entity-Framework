using RIAPP.DataService.Core.CodeGen;
using RIAPP.DataService.Core.Security;
using RIAPP.DataService.Utils;

namespace RIAPP.DataService.Core
{
    /// <summary>Resolves the typed dependencies of a domain service.</summary>
    public static class ServiceContainerEx
    {
        /// <summary>Resolves the current user provider from the service container.</summary>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured current user provider.</returns>
        public static IUserProvider GetUserProvider(this IServiceContainer container)
        {
            return container.GetRequiredService<IUserProvider>();
        }

        /// <summary>Resolves the authorization policy evaluator from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured authorization policy evaluator.</returns>
        public static IAuthorizer<TService> GetAuthorizer<TService>(this IServiceContainer<TService> container)
             where TService : BaseDomainService
        {
            return container.GetRequiredService<IAuthorizer<TService>>();
        }

        /// <summary>Resolves the wire value converter from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured wire value converter.</returns>
        public static IValueConverter<TService> GetValueConverter<TService>(this IServiceContainer<TService> container)
                 where TService : BaseDomainService
        {
            return container.GetRequiredService<IValueConverter<TService>>();
        }

        /// <summary>Resolves the field serialization helper from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured field serialization helper.</returns>
        public static IDataHelper<TService> GetDataHelper<TService>(this IServiceContainer<TService> container)
             where TService : BaseDomainService
        {
            return container.GetRequiredService<IDataHelper<TService>>();
        }

        /// <summary>Resolves the change set validator from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured change set validator.</returns>
        public static IValidationHelper<TService> GetValidationHelper<TService>(this IServiceContainer<TService> container)
             where TService : BaseDomainService
        {
            return container.GetRequiredService<IValidationHelper<TService>>();
        }

        /// <summary>Resolves the domain operation dispatcher from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured domain operation dispatcher.</returns>
        public static IServiceOperations<TService> GetServiceOperations<TService>(this IServiceContainer<TService> container)
         where TService : BaseDomainService
        {
            return container.GetRequiredService<IServiceOperations<TService>>();
        }

        /// <summary>Resolves the operation invocation helper from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured operation invocation helper.</returns>
        public static IServiceOperationsHelper<TService> GetServiceHelper<TService>(this IServiceContainer<TService> container)
             where TService : BaseDomainService
        {
            return container.GetRequiredService<IServiceOperationsHelper<TService>>();
        }

        /// <summary>Resolves the entity version accessor from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured entity version accessor.</returns>
        public static IEntityVersionHelper<TService> GetEntityVersionHelper<TService>(this IServiceContainer<TService> container)
            where TService : BaseDomainService
        {
            return container.GetRequiredService<IEntityVersionHelper<TService>>();
        }

        /// <summary>Resolves the client code generator factory from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured client code generator factory.</returns>
        public static ICodeGenFactory<TService> GetCodeGenFactory<TService>(this IServiceContainer<TService> container)
             where TService : BaseDomainService
        {
            return container.GetRequiredService<ICodeGenFactory<TService>>();
        }

        /// <summary>Resolves the change set handler factory from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured change set handler factory.</returns>
        public static ICRUDOperationsUseCaseFactory<TService> GetCRUDOperationsUseCaseFactory<TService>(this IServiceContainer<TService> container)
             where TService : BaseDomainService
        {
            return container.GetRequiredService<ICRUDOperationsUseCaseFactory<TService>>();
        }

        /// <summary>Resolves the query handler factory from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured query handler factory.</returns>
        public static IQueryOperationsUseCaseFactory<TService> GetQueryOperationsUseCaseFactory<TService>(this IServiceContainer<TService> container)
            where TService : BaseDomainService
        {
            return container.GetRequiredService<IQueryOperationsUseCaseFactory<TService>>();
        }

        /// <summary>Resolves the row refresh handler factory from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured row refresh handler factory.</returns>
        public static IRefreshOperationsUseCaseFactory<TService> GetRefreshOperationsUseCaseFactory<TService>(this IServiceContainer<TService> container)
            where TService : BaseDomainService
        {
            return container.GetRequiredService<IRefreshOperationsUseCaseFactory<TService>>();
        }

        /// <summary>Resolves the custom method handler factory from the service container.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <param name="container">Container for the current domain service.</param>
        /// <returns>The configured custom method handler factory.</returns>
        public static IInvokeOperationsUseCaseFactory<TService> GetInvokeOperationsUseCaseFactory<TService>(this IServiceContainer<TService> container)
            where TService : BaseDomainService
        {
            return container.GetRequiredService<IInvokeOperationsUseCaseFactory<TService>>();
        }
    }
}