using RIAPP.DataService.Core.Types;
using System;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core
{
    /// <summary>Provides request and entity access to handlers for a domain service.</summary>
    /// <typeparam name="TDataService">Domain service type owning the operation.</typeparam>
    /// <typeparam name="TModel">Model type exposed by the service.</typeparam>
    public class BaseDataManager<TDataService, TModel> : IDataManager, IDataServiceComponent
        where TDataService : BaseDomainService
        where TModel : class
    {
        /// <inheritdoc/>
        BaseDomainService IDataServiceComponent.DataService => DataService;

        /// <summary>Exposes the typed domain service used by this manager.</summary>
        public TDataService DataService => (TDataService)RequestContext.DataService;

        /// <summary>Provides the ambient operation and row state.</summary>
        protected RequestContext RequestContext => RequestContext.Current;

        /// <summary>Gets the query being executed when the current operation is a read.</summary>
        protected QueryRequest CurrentQueryInfo => RequestContext.CurrentQueryInfo;

        /// <inheritdoc/>
        public virtual Task AfterExecuteChangeSet(ChangeSetRequest changeSet)
        {
            return Task.CompletedTask;
        }

        /// <inheritdoc/>
        public virtual Task AfterChangeSetCommited(ChangeSetRequest changeSet, SubResultList refreshResult)
        {
            return Task.CompletedTask;
        }

        /// <inheritdoc/>
        public IServiceContainer ServiceContainer => DataService.ServiceContainer;


        /// <summary>Finds a submitted parent by runtime type.</summary>
        /// <param name="entityType">CLR type of the entity.</param>
        /// <returns>The corresponding parent entity or null.</returns>
        public object GetParent(Type entityType)
        {
            return RequestContext.GetParent(entityType);
        }

        /// <summary>Retrieves the active row before modification.</summary>
        /// <returns>The original model cast to the requested type.</returns>
        public TModel GetOriginal()
        {
            return RequestContext.GetOriginal<TModel>();
        }

        /// <summary>Finds a submitted parent by model type.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <returns>The parent model or null.</returns>
        public T GetParent<T>()
            where T : class
        {
            return RequestContext.GetParent<T>();
        }
    }
}