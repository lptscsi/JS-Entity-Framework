using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System;
using System.Security.Claims;

namespace RIAPP.DataService.Core
{
    /// <summary>Carries the active operation and its per-request state through asynchronous calls.</summary>
    /// <param name="dataService">Domain service handling the request.</param>
    /// <param name="dbSet">Current set, if the operation targets one.</param>
    /// <param name="changeSet">Batch of related changes submitted by the client.</param>
    /// <param name="rowInfo">Submitted row and its operation state.</param>
    /// <param name="queryInfo">Current query, if the operation is a read.</param>
    /// <param name="operation">Service operation associated with this context.</param>
    public class RequestContext(BaseDomainService dataService,
        DbSet dbSet = null,
        ChangeSetRequest changeSet = null,
        RowInfo rowInfo = null,
        QueryRequest queryInfo = null,
        ServiceOperationType operation = ServiceOperationType.None) : IEntityVersionProvider
    {
        /// <summary>Gets the innermost active request context.</summary>
        /// <exception cref="System.InvalidOperationException">No request scope is active in the current execution context.</exception>
        public static RequestContext Current
        {
            get
            {
                RequestContext reqCtxt = RequestCallContext.CurrentContext;
                if (reqCtxt == null)
                {
                    throw new InvalidOperationException("Current RequestCallContext is null");
                }

                return reqCtxt;
            }
        }

        /// <summary>Identifies the principal executing this request.</summary>
        public ClaimsPrincipal User => DataService.User;

        /// <summary>Provides the current entity set for row operations.</summary>
        public DbSet CurrentDbSet { get; } = dbSet;

        /// <summary>Provides the batch being processed during a save.</summary>
        public ChangeSetRequest CurrentChangeSet { get; } = changeSet;

        /// <summary>Provides the row currently being changed.</summary>
        public RowInfo CurrentRowInfo { get; } = rowInfo;

        /// <summary>Provides query arguments and paging information during a read.</summary>
        public QueryRequest CurrentQueryInfo { get; } = queryInfo;

        /// <summary>Identifies the operation for which this scope was created.</summary>
        public ServiceOperationType CurrentOperation { get; } = operation;

        /// <summary>Holds additional state shared by handlers in this request.</summary>
        public dynamic DataBag => _dataBag.Value;

        /// <summary>Provides the service that owns the request.</summary>
        public BaseDomainService DataService
        {
            get;
        } = dataService ?? throw new ArgumentNullException(nameof(dataService));

        #region Private Fields

        private readonly Lazy<dynamic> _dataBag = null;

        #endregion

        #region IEntityVersionProvider

        /// <inheritdoc/>
        object IEntityVersionProvider.GetOriginal()
        {
            return DataService.ServiceContainer.EntityVersionHelper.GetOriginalEntity(CurrentRowInfo);
        }

        /// <inheritdoc/>
        public object GetParent(Type entityType)
        {
            return DataService.ServiceContainer.EntityVersionHelper.GetParentEntity(entityType, CurrentRowInfo);
        }

        /// <inheritdoc/>
        public TModel GetOriginal<TModel>()
            where TModel : class
        {
            return DataService.ServiceContainer.EntityVersionHelper.GetOriginalEntity<TModel>(CurrentRowInfo);
        }

        /// <inheritdoc/>
        public TModel GetParent<TModel>()
            where TModel : class
        {
            return DataService.ServiceContainer.EntityVersionHelper.GetParentEntity<TModel>(CurrentRowInfo);
        }

        #endregion
    }
}