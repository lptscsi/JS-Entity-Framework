using System;

namespace RIAPP.DataService.Core
{
    /// <summary>Creates handlers for data queries.</summary>
    public interface IQueryOperationsUseCaseFactory
    {
        /// <summary>Configures query dispatch and error reporting.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="onError">Callback that maps an exception to a client-facing message.</param>
        /// <returns>The query handler.</returns>
        IQueryOperationsUseCase Create(BaseDomainService service, Func<Exception, string> onError);
    }

    /// <summary>Creates typed query handlers.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IQueryOperationsUseCaseFactory<TService> : IQueryOperationsUseCaseFactory
        where TService : BaseDomainService
    {
        /// <summary>Binds query execution to the supplied service.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="onError">Callback that maps an exception to a client-facing message.</param>
        /// <returns>The typed query handler.</returns>
        IQueryOperationsUseCase<TService> Create(TService service, Func<Exception, string> onError);
    }
}