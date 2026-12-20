using System;

namespace RIAPP.DataService.Core
{
    /// <summary>Exposes the original and parent entities for the current operation.</summary>
    public interface IEntityVersionProvider
    {
        /// <summary>Gets the original values for the active row.</summary>
        /// <returns>The original entity instance.</returns>
        object GetOriginal();

        /// <summary>Finds a parent of the active row by entity type.</summary>
        /// <param name="entityType">CLR type of the entity.</param>
        /// <returns>The matching parent or null.</returns>
        object GetParent(Type entityType);

        /// <summary>Gets the active row's original values as a typed model.</summary>
        /// <typeparam name="TModel">Model type exposed by the service.</typeparam>
        /// <returns>The original entity cast to the requested type.</returns>
        TModel GetOriginal<TModel>()
            where TModel : class;

        /// <summary>Finds a typed parent of the current row.</summary>
        /// <typeparam name="TModel">Model type exposed by the service.</typeparam>
        /// <returns>The parent model or null.</returns>
        TModel GetParent<TModel>()
            where TModel : class;
    }
}