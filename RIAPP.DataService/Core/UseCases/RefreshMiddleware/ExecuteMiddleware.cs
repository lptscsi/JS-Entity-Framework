using Pipeline;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.UseCases.RefreshMiddleware
{
    /// <summary>Reloads a single entity and refreshes the supplied row.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class ExecuteMiddleware<TService>
         where TService : BaseDomainService
    {
        private readonly RequestDelegate<RefreshContext<TService>> _next;

        // The pipeline builder passes options to all middleware constructors.
        /// <summary>Connects row refresh to the remaining stages.</summary>
        /// <param name="next">Next stage in the request pipeline.</param>
        /// <param name="options">Options supplied when the middleware is constructed.</param>
        public ExecuteMiddleware(RequestDelegate<RefreshContext<TService>> next, RefreshMiddlewareOptions<TService> options)
        {
            _next = next;
        }

        /// <summary>Dispatches the refresh method and writes the returned values.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <returns>A task that completes when this stage and any subsequent stages it calls have finished.</returns>
        public async Task Invoke(RefreshContext<TService> ctx)
        {
            DbSetInfo dbSetInfo = ctx.Request.GetDbSetInfo() ?? throw new InvalidOperationException($"Could not get the DbSet for {ctx.Request.dbSetName}");
            IServiceOperationsHelper<TService> serviceHelper = ctx.ServiceContainer.GetServiceHelper();
            RunTimeMetadata metadata = ctx.Service.GetMetadata();

            RequestContext req = RefreshContext<TService>.CreateRequestContext(ctx.Service, ctx.Request.rowInfo);
            using (RequestCallContext callContext = new(req))
            {
                MethodInfoData methodData = metadata.GetOperationMethodInfo(ctx.Request.dbSetName, MethodType.Refresh);
                object instance = serviceHelper.GetMethodOwner(dbSetInfo.dbSetName, methodData);
                object invokeRes = methodData.MethodInfo.Invoke(instance, new object[] { ctx.Request });
                object dbEntity = await PropHelper.GetMethodResult(invokeRes);

                if (dbEntity != null)
                {
                    serviceHelper.UpdateRowInfoFromEntity(dbEntity, ctx.Request.rowInfo);
                }
                else
                {
                    throw new InvalidOperationException($"Refresh Operation for {ctx.Request.dbSetName} did not return a result");
                }
            }

            await _next(ctx);
        }
    }
}
