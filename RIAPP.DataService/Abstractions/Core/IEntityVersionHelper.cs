using RIAPP.DataService.Core.Types;
using System;

namespace RIAPP.DataService.Core
{
    /// <summary>Reconstructs original entities and resolves parents during changes.</summary>
    public interface IEntityVersionHelper
    {
        /// <summary>Retrieves the original entity for a submitted row.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>The saved original instance.</returns>
        object GetOriginalEntity(RowInfo rowInfo);

        /// <summary>Builds an original entity from the row's submitted values.</summary>
        /// <param name="entity">Entity to populate with original field values.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>The entity populated with original values.</returns>
        object GetOriginalEntity(object entity, RowInfo rowInfo);

        /// <summary>Retrieves an original entity as the requested model type.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>The typed original instance.</returns>
        T GetOriginalEntity<T>(RowInfo rowInfo)
            where T : class;
        /// <summary>Resolves a submitted parent by its entity type.</summary>
        /// <param name="entityType">CLR type of the entity.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>The matching parent entity, or null when absent.</returns>
        object GetParentEntity(Type entityType, RowInfo rowInfo);

        /// <summary>Resolves a submitted parent of the requested type.</summary>
        /// <typeparam name="T">Requested model type.</typeparam>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>The typed parent, or null when absent.</returns>
        T GetParentEntity<T>(RowInfo rowInfo)
            where T : class;
    }

    /// <summary>Binds entity version lookup to a specific domain service.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IEntityVersionHelper<TService> : IEntityVersionHelper
        where TService : BaseDomainService
    {

    }
}