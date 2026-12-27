using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core
{
    /// <summary>Maps client rows to entities and dispatches manager callbacks.</summary>
    public interface IServiceOperationsHelper
    {
        /// <summary>Notifies participating data managers after execution.</summary>
        /// <param name="message">Request being processed.</param>
        /// <returns>A task that completes when all participating managers have been notified.</returns>
        Task AfterExecuteChangeSet(ChangeSetRequest message);

        /// <summary>Notifies participating managers after commit and collects refresh data.</summary>
        /// <param name="changeSet">Batch of related changes submitted by the client.</param>
        /// <param name="refreshResult">Collection to receive related rows for the response.</param>
        /// <returns>A task that completes when the managers have supplied their refresh results.</returns>
        Task AfterChangeSetCommited(ChangeSetRequest changeSet, SubResultList refreshResult);

        /// <summary>Finds the service or data manager implementing an operation.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <param name="methodData">Resolved handler and reflected method.</param>
        /// <returns>The instance on which to invoke the method.</returns>
        object GetMethodOwner(string dbSetName, MethodInfoData methodData);
        /// <summary>Applies submitted field values to an entity or nested object.</summary>
        /// <param name="entity">Entity whose values participate in this operation.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <param name="path">Path prefix for nested fields.</param>
        /// <param name="values">Submitted field values and change flags.</param>
        /// <param name="isOriginal">True to apply original values instead of current values.</param>
        void ApplyValues(object entity, RowInfo rowInfo, string path, ValueChange[] values, bool isOriginal);
        /// <summary>Checks which submitted values differ from the processed entity.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <param name="path">Path prefix for nested fields.</param>
        /// <param name="values">Submitted field values and change flags.</param>
        void CheckValuesChanges(RowInfo rowInfo, string path, ValueChange[] values);
        /// <summary>Compares the serialized entity field with the submitted value.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <param name="fullName">Dot-separated path from the entity root.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="newVal">Receives the serialized field value.</param>
        /// <returns>True if the values differ.</returns>
        bool IsEntityValueChanged(RowInfo rowInfo, string fullName, Field fieldInfo, out string newVal);
        /// <summary>Populates an entity from a row and links parents for new entities.</summary>
        /// <param name="entity">Entity whose values participate in this operation.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <param name="isOriginal">True to apply original values instead of current values.</param>
        void UpdateEntityFromRowInfo(object entity, RowInfo rowInfo, bool isOriginal);
        /// <summary>Copies server-generated changes into the response row.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        void UpdateRowInfoAfterUpdates(RowInfo rowInfo);
        /// <summary>Refreshes a row from its associated entity.</summary>
        /// <param name="entity">Entity whose values participate in this operation.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        void UpdateRowInfoFromEntity(object entity, RowInfo rowInfo);
        /// <summary>Writes serialized entity values into the specified change records.</summary>
        /// <param name="entity">Entity whose values participate in this operation.</param>
        /// <param name="path">Path prefix for nested fields.</param>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <param name="values">Submitted field values and change flags.</param>
        void UpdateValuesFromEntity(object entity, string path, DbSetInfo dbSetInfo, ValueChange[] values);
    }

    /// <summary>Provides row mapping and dispatch for one domain service type.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IServiceOperationsHelper<TService> : IServiceOperationsHelper
        where TService : BaseDomainService
    {

    }
}