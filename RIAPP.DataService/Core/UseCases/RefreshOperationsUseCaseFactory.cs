using System;

namespace RIAPP.DataService.Core
{
    /// <summary>Creates handlers using the configured refresh pipeline.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="func">Factory for the configured request pipeline.</param>
    public class RefreshOperationsUseCaseFactory<TService>(Func<BaseDomainService, Func<Exception, string>, IRefreshOperationsUseCase<TService>> func) : IRefreshOperationsUseCaseFactory<TService>
        where TService : BaseDomainService
    {
        private readonly Func<BaseDomainService, Func<Exception, string>, IRefreshOperationsUseCase<TService>> _func = func;

        /// <inheritdoc/>
        public IRefreshOperationsUseCase Create(BaseDomainService service, Func<Exception, string> onError)
        {
            return _func(service, onError);
        }

        /// <inheritdoc/>
        public IRefreshOperationsUseCase<TService> Create(TService service, Func<Exception, string> onError)
        {
            return _func(service, onError);
        }
    }
}
