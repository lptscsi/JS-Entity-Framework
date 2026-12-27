using Pipeline;
using RIAPP.DataService.Core.Types;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.ExceptionServices;

namespace RIAPP.DataService.Core.UseCases.CRUDMiddleware
{
    /// <summary>Carries a change set and shared state through the save pipeline.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="request">Client request to process.</param>
    /// <param name="response">Completed response to publish.</param>
    /// <param name="service">Domain service handling the request.</param>
    /// <param name="serviceContainer">Dependencies for the current domain service.</param>
    public class CRUDContext<TService>(
        ChangeSetRequest request,
        ChangeSetResponse response,
        TService service,
        IServiceContainer<TService> serviceContainer) : IRequestContext
        where TService : BaseDomainService
    {
        /// <summary>Identifies the prepared graph in the request property bag.</summary>
        public const string CHANGE_GRAPH_KEY = "change_graph";
        /// <summary>Identifies the service callbacks in the request property bag.</summary>
        public const string CHANGE_METHODS_KEY = "change_methods";

        private ExceptionDispatchInfo _ExceptionInfo = null;

        /// <summary>Creates an ambient context for one submitted row.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="changeSet">Batch of related changes submitted by the client.</param>
        /// <param name="rowInfo">Submitted change to make current.</param>
        /// <returns>The context for the save operation.</returns>
        public static RequestContext CreateRequestContext(TService service, ChangeSetRequest changeSet, RowInfo rowInfo = null)
        {
            DbSet dbSet = rowInfo == null ? null : changeSet.dbSets.Where(d => d.dbSetName == rowInfo.GetDbSetInfo().dbSetName).Single();
            return new RequestContext(service, changeSet: changeSet, dbSet: dbSet, rowInfo: rowInfo,
                operation: ServiceOperationType.SaveChanges);
        }


        // Gets a key/value collection that can be used to share data between middleware.
        /// <summary>Shares state between middleware stages of this request.</summary>
        public IDictionary<string, object> Properties { get; } = new Expando();

        /// <inheritdoc/>
        public void AddLogItem(string str)
        {
        }

        /// <summary>Contains the submitted batch.</summary>
        public ChangeSetRequest Request { get; } = request;
        /// <summary>Accumulates the processed rows and related results.</summary>
        public ChangeSetResponse Response { get; } = response;
        /// <inheritdoc/>
        public IServiceProvider RequestServices => ServiceContainer.ServiceProvider;

        /// <inheritdoc/>
        public void CaptureException(Exception ex)
        {
            _ExceptionInfo = ExceptionDispatchInfo.Capture(ex);
        }

        /// <summary>Stores the exception captured during pipeline processing.</summary>
        public Exception ProcessingException => _ExceptionInfo?.SourceException;

        /// <summary>Provides dependencies scoped to the current request.</summary>
        public IServiceContainer<TService> ServiceContainer { get; } = serviceContainer;

        /// <summary>Identifies the service processing the change set.</summary>
        public TService Service { get; } = service;

        /// <summary>Rethrows a captured processing failure.</summary>
        public void ReThrow()
        {
            _ExceptionInfo?.Throw();
        }
    }
}
