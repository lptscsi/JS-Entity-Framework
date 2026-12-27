using RIAPP.DataService.Core.Types;
using System;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core
{
    /// <summary>Persists the validated batch.</summary>
    /// <returns>A task that completes when the validated batch has been persisted.</returns>
    public delegate Task ChangeSetExecutor();
    /// <summary>Runs after persistence and before the final response.</summary>
    /// <returns>A task that completes when the post-execution callback has returned.</returns>
    public delegate Task AfterChangeSetExecuted();
    /// <summary>Collects related results to refresh following commit.</summary>
    /// <param name="subResults">Collection to receive related results.</param>
    /// <returns>A task that completes when the service has supplied its refresh results.</returns>
    public delegate Task AfterChangeSetCommited(SubResultList subResults);

    /// <summary>Groups the callbacks used to execute a change set.</summary>
    /// <param name="onError">Callback that maps an exception to a client-facing message.</param>
    /// <param name="trackChanges">Callback for recording tracked row changes.</param>
    /// <param name="executeChangeSet">Callback that persists validated changes.</param>
    /// <param name="afterChangeSetExecuted">Callback invoked after persistence.</param>
    /// <param name="subResultsExecutor">Post-commit callback for collecting related results.</param>
    public class CRUDServiceMethods(Func<Exception, string> onError,
    Action<RowInfo> trackChanges,
    ChangeSetExecutor executeChangeSet,
    AfterChangeSetExecuted afterChangeSetExecuted,
    AfterChangeSetCommited subResultsExecutor)
    {
        /// <summary>Converts an operation exception into a client-facing message.</summary>
        public Func<Exception, string> OnError { get; } = onError;
        /// <summary>Records the changes made to a submitted row.</summary>
        public Action<RowInfo> TrackChanges { get; } = trackChanges;
        /// <summary>Persists the prepared changes.</summary>
        public ChangeSetExecutor ExecuteChangeSet { get; } = executeChangeSet;
        /// <summary>Runs service hooks after change execution.</summary>
        public AfterChangeSetExecuted AfterChangeSetExecuted { get; } = afterChangeSetExecuted;
        /// <summary>Supplies related results after commit.</summary>
        public AfterChangeSetCommited AfterChangeSetCommited { get; } = subResultsExecutor;
    }


    /// <summary>Creates a handler for change-set requests.</summary>
    public interface ICRUDOperationsUseCaseFactory
    {
        /// <summary>Combines the service and persistence callbacks.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="serviceMethods">Callbacks supplied by the domain service.</param>
        /// <returns>A configured change-set handler.</returns>
        ICRUDOperationsUseCase Create(BaseDomainService service, CRUDServiceMethods serviceMethods);
    }

    /// <summary>Creates change-set handlers for a particular service type.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface ICRUDOperationsUseCaseFactory<TService> : ICRUDOperationsUseCaseFactory
        where TService : BaseDomainService
    {
        /// <summary>Binds the change-set pipeline to a service instance.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="serviceMethods">Callbacks supplied by the domain service.</param>
        /// <returns>The configured handler.</returns>
        ICRUDOperationsUseCase<TService> Create(TService service, CRUDServiceMethods serviceMethods);
    }

}
