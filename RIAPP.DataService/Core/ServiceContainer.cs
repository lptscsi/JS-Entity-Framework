using Microsoft.Extensions.DependencyInjection;
using RIAPP.DataService.Core.CodeGen;
using RIAPP.DataService.Core.Security;
using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;
using System.Threading;

namespace RIAPP.DataService.Core
{
    /// <summary>Resolves service dependencies and manages scopes created for nested operations.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class ServiceContainer<TService> : IServiceContainer<TService>, IDisposable
        where TService : BaseDomainService
    {
        private IDisposable _scope;
        private readonly IServiceProvider _provider;
        private readonly ISerializer _serializer;

        /// <summary>Wraps a provider and serializer for the current service.</summary>
        /// <param name="serviceProvider">Resolver for registered dependencies.</param>
        /// <param name="serializer">Serializer used for client payloads.</param>
        public ServiceContainer(IServiceProvider serviceProvider, ISerializer serializer)
        {
            _provider = serviceProvider ?? throw new ArgumentNullException(nameof(serviceProvider));
            _serializer = serializer ?? throw new ArgumentNullException(nameof(serializer));
            _scope = null;
        }

        /// <summary>Creates a child scope using the parent container's scope factory.</summary>
        /// <param name="serviceContainer">Dependencies for the current domain service.</param>
        /// <param name="serializer">Serializer used for client payloads.</param>
        private ServiceContainer(ServiceContainer<TService> serviceContainer, ISerializer serializer)
        {
            IServiceScopeFactory scopeFactory = serviceContainer.GetRequiredService<IServiceScopeFactory>();
            IServiceScope scope = scopeFactory.CreateScope();
            _provider = scope.ServiceProvider;
            _scope = scope;
            _serializer = serializer;
        }

        /// <inheritdoc/>
        IServiceContainer IServiceContainer.CreateScope()
        {
            return CreateScope();
        }

        /// <inheritdoc/>
        public IServiceContainer<TService> CreateScope()
        {
            return new ServiceContainer<TService>(this, _serializer);
        }

        /// <inheritdoc/>
        public object GetService(Type serviceType)
        {
            return _provider.GetService(serviceType);
        }

        /// <inheritdoc/>
        public T GetService<T>()
        {
            return _provider.GetService<T>();
        }

        /// <inheritdoc/>
        public T GetRequiredService<T>()
        {
            return _provider.GetRequiredService<T>();
        }

        /// <inheritdoc/>
        public IEnumerable<object> GetServices(Type serviceType)
        {
            return _provider.GetServices(serviceType);
        }

        /// <inheritdoc/>
        public IEnumerable<T> GetServices<T>()
        {
            return _provider.GetServices<T>();
        }

        /// <inheritdoc/>
        public IServiceProvider ServiceProvider => _provider;

        /// <inheritdoc/>
        public ISerializer Serializer => _serializer;

        /// <inheritdoc/>
        IServiceOperationsHelper IServiceContainer.ServiceHelper => this.GetServiceHelper();

        /// <inheritdoc/>
        IEntityVersionHelper IServiceContainer.EntityVersionHelper => this.GetEntityVersionHelper();

        /// <inheritdoc/>
        IDataHelper IServiceContainer.DataHelper => this.GetDataHelper();

        /// <inheritdoc/>
        IValueConverter IServiceContainer.ValueConverter => this.GetValueConverter();

        /// <inheritdoc/>
        IAuthorizer IServiceContainer.Authorizer => this.GetAuthorizer();

        /// <inheritdoc/>
        ICodeGenFactory IServiceContainer.CodeGenFactory => this.GetCodeGenFactory();

        /// <inheritdoc/>
        ICRUDOperationsUseCaseFactory IServiceContainer.CRUDOperationsUseCaseFactory => this.GetCRUDOperationsUseCaseFactory();

        /// <inheritdoc/>
        IQueryOperationsUseCaseFactory IServiceContainer.QueryOperationsUseCaseFactory => this.GetQueryOperationsUseCaseFactory();

        /// <inheritdoc/>
        IRefreshOperationsUseCaseFactory IServiceContainer.RefreshOperationsUseCaseFactory => this.GetRefreshOperationsUseCaseFactory();

        /// <inheritdoc/>
        IInvokeOperationsUseCaseFactory IServiceContainer.InvokeOperationsUseCaseFactory => this.GetInvokeOperationsUseCaseFactory();

        /// <summary>Releases the child dependency scope when this container owns it.</summary>
        public void Dispose()
        {
            IDisposable scope = Interlocked.Exchange(ref _scope, null);
            scope?.Dispose();
        }
    }
}