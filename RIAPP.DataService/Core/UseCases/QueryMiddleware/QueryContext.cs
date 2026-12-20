using Pipeline;
using RIAPP.DataService.Core.Types;
using System;
using System.Collections.Generic;
using System.Runtime.ExceptionServices;

namespace RIAPP.DataService.Core.UseCases.QueryMiddleware
{
    /// <summary>Carries a read request through the query pipeline.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="request">Client request to process.</param>
    /// <param name="response">Completed response to publish.</param>
    /// <param name="service">Domain service handling the request.</param>
    /// <param name="serviceContainer">Dependencies for the current domain service.</param>
    /// <param name="isMultyPage">True for multiple pages on a paging-enabled set.</param>
    public class QueryContext<TService>(
        QueryRequest request,
        QueryResponse response,
        TService service,
        IServiceContainer<TService> serviceContainer,
        bool isMultyPage) : IRequestContext
        where TService : BaseDomainService
    {
        private ExceptionDispatchInfo _ExceptionInfo = null;

        /// <summary>Creates the ambient context for a query.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="queryInfo">Current query, if the operation is a read.</param>
        /// <returns>The context containing the current query.</returns>
        public static RequestContext CreateRequestContext(TService service, QueryRequest queryInfo)
        {
            return new RequestContext(service, queryInfo: queryInfo, operation: ServiceOperationType.Query);
        }


        // Gets a key/value collection that can be used to share data between middleware.
        /// <summary>Shares request-local state between query stages.</summary>
        public IDictionary<string, object> Properties { get; } = new Expando();

        /// <summary>Indicates whether the request spans multiple pages.</summary>
        public bool IsMultyPage { get; } = isMultyPage;

        /// <inheritdoc/>
        public void AddLogItem(string str)
        {
        }

        /// <summary>Contains the query and its arguments.</summary>
        public QueryRequest Request { get; } = request;
        /// <summary>Receives the columns, rows, subsets and optional count.</summary>
        public QueryResponse Response { get; } = response;
        /// <inheritdoc/>
        public IServiceProvider RequestServices => ServiceContainer.ServiceProvider;

        /// <inheritdoc/>
        public void CaptureException(Exception ex)
        {
            _ExceptionInfo = ExceptionDispatchInfo.Capture(ex);
        }

        /// <summary>Retains the captured query failure.</summary>
        public Exception ProcessingException => _ExceptionInfo?.SourceException;

        /// <summary>Provides dependencies for the query pipeline.</summary>
        public IServiceContainer<TService> ServiceContainer { get; } = serviceContainer;

        /// <summary>Identifies the service processing the query.</summary>
        public TService Service { get; } = service;

        /// <summary>Rethrows a captured query failure.</summary>
        public void ReThrow()
        {
            _ExceptionInfo?.Throw();
        }
    }
}
