using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Resources;
using System;
using System.Collections.Generic;
using System.Linq;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Combines resolved entity sets, associations and executable operations.</summary>
    /// <param name="dbSets">Entity sets indexed by name.</param>
    /// <param name="associations">Relationships between the registered sets.</param>
    /// <param name="svcMethods">Index of query and invocation methods.</param>
    /// <param name="operMethods">Index of row operation handlers.</param>
    /// <param name="typeScriptImports">Additional imports for generated clients.</param>
    public class RunTimeMetadata(
        DbSetInfoMap dbSets,
        AssociationMap associations,
        MethodMap svcMethods,
        OperationalMethods operMethods,
        string[] typeScriptImports)
    {
        private readonly OperationalMethods _operMethods = operMethods;
        private readonly MethodMap _svcMethods = svcMethods;

        /// <summary>Lists the imports required by generated TypeScript declarations.</summary>
        public string[] TypeScriptImports
        {
            get;
        } = typeScriptImports;

        /// <summary>Groups registered sets by their CLR entity type.</summary>
        public ILookup<Type, DbSetInfo> DbSetsByEntityType => DbSets.DbSetsByEntityType;

        /// <summary>Resolves a required query on an entity set.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <param name="name">Name of the query.</param>
        /// <returns>The registered query descriptor.</returns>
        public MethodDescription GetQueryMethod(string dbSetName, string name)
        {
            MethodDescription method = _svcMethods.GetQueryMethod(dbSetName, name);
            if (method == null)
            {
                throw new DomainServiceException(string.Format(ErrorStrings.ERR_QUERY_NAME_INVALID, name));
            }
            return method;
        }

        /// <summary>Enumerates queries registered for an entity set.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <returns>The matching query descriptors.</returns>
        public IEnumerable<MethodDescription> GetQueryMethods(string dbSetName)
        {
            return _svcMethods.GetQueryMethods(dbSetName);
        }

        /// <summary>Resolves a required invocable method.</summary>
        /// <param name="name">Name of the invocable method.</param>
        /// <returns>The registered method descriptor.</returns>
        public MethodDescription GetInvokeMethod(string name)
        {
            MethodDescription method = _svcMethods.GetInvokeMethod(name);
            if (method == null)
            {
                throw new DomainServiceException(string.Format(ErrorStrings.ERR_METH_NAME_INVALID, name));
            }
            return method;
        }

        /// <summary>Enumerates all directly invocable methods.</summary>
        /// <returns>The registered invocation descriptors.</returns>
        public IEnumerable<MethodDescription> GetInvokeMethods()
        {
            return _svcMethods.GetInvokeMethods();
        }

        /// <summary>Finds the row handler for an operation.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <param name="methodType">Kind of operation to locate.</param>
        /// <returns>The handler descriptor or null if absent.</returns>
        public MethodInfoData GetOperationMethodInfo(string dbSetName, MethodType methodType)
        {
            return _operMethods.GetMethod(dbSetName, methodType);
        }

        /// <summary>Indexes resolved sets by their metadata names.</summary>
        public DbSetInfoMap DbSets { get; } = dbSets;

        /// <summary>Indexes relationships by association name.</summary>
        public AssociationMap Associations { get; } = associations;

        /// <summary>Provides query and invocation signatures for metadata export.</summary>
        public MethodsList MethodDescriptions => new(_svcMethods.Values);

    }
}