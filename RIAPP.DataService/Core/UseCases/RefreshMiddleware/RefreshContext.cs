using Pipeline;
using RIAPP.DataService.Core.Types;
using System;
using System.Collections.Generic;
using System.Runtime.ExceptionServices;

namespace RIAPP.DataService.Core.UseCases.RefreshMiddleware
{
    /// <summary>Carries a single-row reload through the refresh pipeline.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="request">Client request to process.</param>
    /// <param name="response">Completed response to publish.</param>
    /// <param name="service">Domain service handling the request.</param>
    /// <param name="serviceContainer">Dependencies for the current domain service.</param>
    public class RefreshContext<TService>(
        RefreshRequest request,
        RefreshResponse response,
        TService service,
        IServiceContainer<TService> serviceContainer
          ) : IRequestContext
        where TService : BaseDomainService
    {
        private ExceptionDispatchInfo _ExceptionInfo = null;

        /// <summary>Creates the ambient context for the row being reloaded.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="rowInfo">Row being refreshed.</param>
        /// <returns>The row refresh context.</returns>
        public static RequestContext CreateRequestContext(TService service, RowInfo rowInfo)
        {
            return new RequestContext(service, rowInfo: rowInfo, operation: ServiceOperationType.RowRefresh);
        }


        // Gets a key/value collection that can be used to share data between middleware.
        /// <summary>Shares request-local state between refresh stages.</summary>
        public IDictionary<string, object> Properties { get; } = new Expando();

        /// <summary>Indicates whether this context represents a multi-page operation.</summary>
        public bool IsMultyPage { get; }

        /// <inheritdoc/>
        public void AddLogItem(string str)
        {
        }

        /// <summary>Contains the row and its set name.</summary>
        public RefreshRequest Request { get; } = request;
        /// <summary>Receives the refreshed row or reported failure.</summary>
        public RefreshResponse Response { get; } = response;
        /// <inheritdoc/>
        public IServiceProvider RequestServices => ServiceContainer.ServiceProvider;

        /// <inheritdoc/>
        public void CaptureException(Exception ex)
        {
            _ExceptionInfo = ExceptionDispatchInfo.Capture(ex);
        }

        /// <summary>Retains the captured refresh failure.</summary>
        public Exception ProcessingException => _ExceptionInfo?.SourceException;

        /// <summary>Provides dependencies for the refresh pipeline.</summary>
        public IServiceContainer<TService> ServiceContainer { get; } = serviceContainer;

        /// <summary>Identifies the service processing the refresh.</summary>
        public TService Service { get; } = service;

        /// <summary>Rethrows a captured refresh failure.</summary>
        public void ReThrow()
        {
            _ExceptionInfo?.Throw();
        }
    }
}
