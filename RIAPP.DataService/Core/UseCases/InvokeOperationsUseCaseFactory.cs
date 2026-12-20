using System;

namespace RIAPP.DataService.Core
{
    /// <summary>Creates handlers using the configured invocation pipeline.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="func">Factory for the configured request pipeline.</param>
    public class InvokeOperationsUseCaseFactory<TService>(Func<BaseDomainService, Func<Exception, string>, IInvokeOperationsUseCase<TService>> func) : IInvokeOperationsUseCaseFactory<TService>
        where TService : BaseDomainService
    {
        private readonly Func<BaseDomainService, Func<Exception, string>, IInvokeOperationsUseCase<TService>> _func = func;

        /// <inheritdoc/>
        public IInvokeOperationsUseCase Create(BaseDomainService service, Func<Exception, string> onError)
        {
            return _func(service, onError);
        }

        /// <inheritdoc/>
        public IInvokeOperationsUseCase<TService> Create(TService service, Func<Exception, string> onError)
        {
            return _func(service, onError);
        }
    }
}
