using System;

namespace RIAPP.DataService.Core
{

    /// <summary>Creates handlers using the configured change-set pipeline.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="func">Factory for the configured request pipeline.</param>
    public class CRUDOperationsUseCaseFactory<TService>(Func<BaseDomainService, CRUDServiceMethods, ICRUDOperationsUseCase<TService>> func) : ICRUDOperationsUseCaseFactory<TService>
        where TService : BaseDomainService
    {
        private readonly Func<BaseDomainService, CRUDServiceMethods, ICRUDOperationsUseCase<TService>> _func = func;

        /// <inheritdoc/>
        public ICRUDOperationsUseCase Create(BaseDomainService service, CRUDServiceMethods serviceMethods)
        {
            return _func(service, serviceMethods);
        }

        /// <inheritdoc/>
        public ICRUDOperationsUseCase<TService> Create(TService service, CRUDServiceMethods serviceMethods)
        {
            return _func(service, serviceMethods);
        }
    }
}
