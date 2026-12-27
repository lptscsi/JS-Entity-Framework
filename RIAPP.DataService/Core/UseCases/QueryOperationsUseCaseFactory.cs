using System;

namespace RIAPP.DataService.Core
{
    /// <summary>Creates handlers using the configured query pipeline.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="func">Factory for the configured request pipeline.</param>
    public class QueryOperationsUseCaseFactory<TService>(Func<BaseDomainService, Func<Exception, string>, IQueryOperationsUseCase<TService>> func) : IQueryOperationsUseCaseFactory<TService>
        where TService : BaseDomainService
    {
        private readonly Func<BaseDomainService, Func<Exception, string>, IQueryOperationsUseCase<TService>> _func = func;

        /// <inheritdoc/>
        public IQueryOperationsUseCase Create(BaseDomainService service, Func<Exception, string> onError)
        {
            return _func(service, onError);
        }

        /// <inheritdoc/>
        public IQueryOperationsUseCase<TService> Create(TService service, Func<Exception, string> onError)
        {
            return _func(service, onError);
        }

    }
}
