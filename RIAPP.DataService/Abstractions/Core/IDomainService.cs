using RIAPP.DataService.Core.CodeGen;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using System;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core
{
    /// <summary>Defines the operations exposed to a data service client.</summary>
    public interface IDomainService : IDisposable
    {
        // provides differnt code generations implemented by providers (csharp, xaml, typescvript etc.)
        /// <summary>Generates source code for the selected language and schema.</summary>
        /// <param name="args">Source generation options.</param>
        /// <returns>The generated source text.</returns>
        string ServiceCodeGen(CodeGenArgs args);

        // information about permissions to execute service operations for the client
        /// <summary>Evaluates the current principal's permissions.</summary>
        /// <returns>The operations available to the caller.</returns>
        Task<Permissions> ServiceGetPermissions();
        // information about service methods, DbSets and their fields information
        /// <summary>Describes the sets, associations and methods exposed to clients.</summary>
        /// <returns>The client-facing metadata.</returns>
        MetadataResult ServiceGetMetadata();

        /// <summary>Runs a named query through the service pipeline.</summary>
        /// <param name="request">Client request to process.</param>
        /// <returns>The requested rows, related subsets and any reported error.</returns>
        Task<QueryResponse> ServiceGetData(QueryRequest request);
        /// <summary>Applies a batch of related inserts, updates and deletions.</summary>
        /// <param name="changeSet">Batch of related changes submitted by the client.</param>
        /// <returns>The processed rows with refreshed values or validation errors.</returns>
        Task<ChangeSetResponse> ServiceApplyChangeSet(ChangeSetRequest changeSet);
        /// <summary>Reloads a single entity by its submitted key.</summary>
        /// <param name="rowInfo">Request containing the row key and set name.</param>
        /// <returns>The refreshed row or a reported error.</returns>
        Task<RefreshResponse> ServiceRefreshRow(RefreshRequest rowInfo);
        /// <summary>Calls an exposed service method using client-supplied arguments.</summary>
        /// <param name="invokeInfo">Method name and serialized arguments.</param>
        /// <returns>The invocation result or a reported error.</returns>
        Task<InvokeResponse> ServiceInvokeMethod(InvokeRequest invokeInfo);
    }
}