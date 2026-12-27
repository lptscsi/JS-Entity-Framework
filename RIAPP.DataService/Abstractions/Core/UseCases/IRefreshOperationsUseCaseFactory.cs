using System;

namespace RIAPP.DataService.Core
{
    /// <summary>Creates handlers for row refresh requests.</summary>
    public interface IRefreshOperationsUseCaseFactory
    {
        /// <summary>Configures row refresh and error reporting.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="onError">Callback that maps an exception to a client-facing message.</param>
        /// <returns>The refresh handler.</returns>
        IRefreshOperationsUseCase Create(BaseDomainService service, Func<Exception, string> onError);
    }

    /// <summary>Creates typed row refresh handlers.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IRefreshOperationsUseCaseFactory<TService> : IRefreshOperationsUseCaseFactory
        where TService : BaseDomainService
    {
        /// <summary>Binds row refresh to the supplied service.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="onError">Callback that maps an exception to a client-facing message.</param>
        /// <returns>The typed refresh handler.</returns>
        IRefreshOperationsUseCase<TService> Create(TService service, Func<Exception, string> onError);
    }
}
