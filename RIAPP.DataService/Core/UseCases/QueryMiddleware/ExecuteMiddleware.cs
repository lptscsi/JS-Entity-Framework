using Pipeline;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.UseCases.QueryMiddleware
{
    /// <summary>Invokes the query and projects its main and related rows.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class ExecuteMiddleware<TService>
         where TService : BaseDomainService
    {
        private readonly RequestDelegate<QueryContext<TService>> _next;

        // The pipeline builder passes options to all middleware constructors.
        /// <summary>Connects query execution to the remaining stages.</summary>
        /// <param name="next">Next stage in the request pipeline.</param>
        /// <param name="options">Options supplied when the middleware is constructed.</param>
        public ExecuteMiddleware(RequestDelegate<QueryContext<TService>> next, QueryMiddlewareOptions<TService> options)
        {
            _next = next;
        }

        /// <summary>Converts parameters and materializes result rows within the request scope.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <returns>A task that completes when this stage and any subsequent stages it calls have finished.</returns>
        public async Task Invoke(QueryContext<TService> ctx)
        {
            DbSetInfo dbSetInfo = ctx.Request.GetDbSetInfo() ?? throw new InvalidOperationException($"Could not get the DbSet for {ctx.Request.dbSetName}");
            IDataHelper<TService> dataHelper = ctx.ServiceContainer.GetDataHelper();
            IServiceOperationsHelper<TService> serviceHelper = ctx.ServiceContainer.GetServiceHelper();
            RunTimeMetadata metadata = ctx.Service.GetMetadata();

            MethodDescription method = metadata.GetQueryMethod(ctx.Request.dbSetName, ctx.Request.queryName);

            LinkedList<object> methParams = new();

            for (int i = 0; i < method.parameters.Count; ++i)
            {
                methParams.AddLast(ctx.Request.paramInfo.GetValue(method.parameters[i].name, method, dataHelper));
            }

            RequestContext req = QueryContext<TService>.CreateRequestContext(ctx.Service, ctx.Request);
            using (RequestCallContext callContext = new(req))
            {
                MethodInfoData methodData = method.GetMethodData();
                object instance = serviceHelper.GetMethodOwner(dbSetInfo.dbSetName, methodData);
                object invokeRes = methodData.MethodInfo.Invoke(instance, [.. methParams]);
                QueryResult queryResult = (QueryResult)await PropHelper.GetMethodResult(invokeRes);

                IEnumerable<object> entities = queryResult.result;
                int? totalCount = queryResult.totalCount;
                RowGenerator rowGenerator = new(dbSetInfo, entities, dataHelper);
                IEnumerable<Row> rows = rowGenerator.CreateRows();

                SubsetsGenerator subsetsGenerator = new(metadata, dataHelper);
                SubsetList subResults = subsetsGenerator.CreateSubsets(queryResult.subResults);

                ctx.Response.columns = dbSetInfo.GetColumns();
                ctx.Response.totalCount = totalCount;
                ctx.Response.rows = rows;
                ctx.Response.subsets = subResults;
                ctx.Response.extraInfo = queryResult.extraInfo;
                ctx.Response.page = queryResult.page;
                ctx.Response.extensions = queryResult.extensions;
            }

            await _next(ctx);
        }
    }
}
