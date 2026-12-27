using System;

namespace RIAPP.DataService.Core
{
    /// <summary>Creates handlers for client method calls.</summary>
    public interface IInvokeOperationsUseCaseFactory
    {
        /// <summary>Configures invocation dispatch and error reporting.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="onError">Callback that maps an exception to a client-facing message.</param>
        /// <returns>The invocation handler.</returns>
        IInvokeOperationsUseCase Create(BaseDomainService service, Func<Exception, string> onError);
    }

    /// <summary>Creates typed invocation handlers.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IInvokeOperationsUseCaseFactory<TService> : IInvokeOperationsUseCaseFactory
        where TService : BaseDomainService
    {
        /// <summary>Binds invocation dispatch to the supplied service.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="onError">Callback that maps an exception to a client-facing message.</param>
        /// <returns>The typed invocation handler.</returns>
        IInvokeOperationsUseCase<TService> Create(TService service, Func<Exception, string> onError);
    }
}