using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core
{
    /// <summary>Dispatches row mutations and validation to registered handlers.</summary>
    public interface IServiceOperations
    {
        /// <summary>Invokes the deletion handler for a submitted entity.</summary>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>A task that completes when the deletion handler has returned.</returns>
        Task DeleteEntity(RunTimeMetadata metadata, RowInfo rowInfo);

        /// <summary>Creates an entity, connects its parents and invokes the insertion handler.</summary>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>A task that completes when the insertion handler has returned.</returns>
        Task InsertEntity(RunTimeMetadata metadata, RowInfo rowInfo);

        /// <summary>Reconstructs current and original values before invoking the update handler.</summary>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>A task that completes when the update handler has returned.</returns>
        Task UpdateEntity(RunTimeMetadata metadata, RowInfo rowInfo);

        /// <summary>Checks the prepared entity and records field errors.</summary>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="requestContext">Active request and its current row.</param>
        /// <returns>True when no validation errors were recorded.</returns>
        Task<bool> ValidateEntity(RunTimeMetadata metadata, RequestContext requestContext);
    }

    /// <summary>Binds change processing to one domain service.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IServiceOperations<TService> : IServiceOperations
        where TService : BaseDomainService
    {

    }
}