using Pipeline;
using RIAPP.DataService.Core.Types;
using System;
using System.Collections.Generic;
using System.Runtime.ExceptionServices;

namespace RIAPP.DataService.Core.UseCases.InvokeMiddleware
{
    /// <summary>Carries a client method call through the invocation pipeline.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="request">Client request to process.</param>
    /// <param name="response">Completed response to publish.</param>
    /// <param name="service">Domain service handling the request.</param>
    /// <param name="serviceContainer">Dependencies for the current domain service.</param>
    public class InvokeContext<TService>(
        InvokeRequest request,
        InvokeResponse response,
        TService service,
        IServiceContainer<TService> serviceContainer) : IRequestContext
        where TService : BaseDomainService
    {
        private ExceptionDispatchInfo _ExceptionInfo = null;

        /// <summary>Creates the ambient scope data for a method call.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <returns>The invocation context.</returns>
        public static RequestContext CreateRequestContext(TService service)
        {
            return new RequestContext(service, operation: ServiceOperationType.InvokeMethod);
        }


        // Gets a key/value collection that can be used to share data between middleware.
        /// <summary>Shares request-local state between invocation stages.</summary>
        public IDictionary<string, object> Properties { get; } = new Expando();

        /// <inheritdoc/>
        public void AddLogItem(string str)
        {
        }

        /// <summary>Contains the method name and arguments.</summary>
        public InvokeRequest Request { get; } = request;
        /// <summary>Receives the method result or reported failure.</summary>
        public InvokeResponse Response { get; } = response;
        /// <inheritdoc/>
        public IServiceProvider RequestServices => ServiceContainer.ServiceProvider;

        /// <inheritdoc/>
        public void CaptureException(Exception ex)
        {
            _ExceptionInfo = ExceptionDispatchInfo.Capture(ex);
        }

        /// <summary>Retains the captured invocation failure.</summary>
        public Exception ProcessingException => _ExceptionInfo?.SourceException;

        /// <summary>Provides dependencies for this invocation.</summary>
        public IServiceContainer<TService> ServiceContainer { get; } = serviceContainer;

        /// <summary>Identifies the service owning the requested method.</summary>
        public TService Service { get; } = service;

        /// <summary>Rethrows a captured invocation failure.</summary>
        public void ReThrow()
        {
            _ExceptionInfo?.Throw();
        }
    }
}
