using Pipeline;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Utils;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.UseCases.InvokeMiddleware
{
    /// <summary>Invokes the registered method with converted client arguments.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class ExecuteMiddleware<TService>
         where TService : BaseDomainService
    {
        private readonly RequestDelegate<InvokeContext<TService>> _next;

        // The pipeline builder passes options to all middleware constructors.
        /// <summary>Connects method execution to the remaining stages.</summary>
        /// <param name="next">Next stage in the request pipeline.</param>
        /// <param name="options">Options supplied when the middleware is constructed.</param>
        public ExecuteMiddleware(RequestDelegate<InvokeContext<TService>> next, InvokeMiddlewareOptions<TService> options)
        {
            _next = next;
        }

        /// <summary>Resolves the method owner and publishes the invocation result.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <returns>A task that completes when this stage and any subsequent stages it calls have finished.</returns>
        public async Task Invoke(InvokeContext<TService> ctx)
        {
            IDataHelper<TService> dataHelper = ctx.ServiceContainer.GetDataHelper();
            IServiceOperationsHelper<TService> serviceHelper = ctx.ServiceContainer.GetServiceHelper();
            RunTimeMetadata metadata = ctx.Service.GetMetadata();
            MethodDescription method = metadata.GetInvokeMethod(ctx.Request.methodName);

            List<object> methParams = [];
            for (int i = 0; i < method.parameters.Count; ++i)
            {
                methParams.Add(ctx.Request.paramInfo.GetValue(method.parameters[i].name, method, dataHelper));
            }
            RequestContext req = InvokeContext<TService>.CreateRequestContext(ctx.Service);
            using (RequestCallContext callContext = new(req))
            {
                MethodInfoData methodData = method.GetMethodData();
                // invoke (aka service methods) are on the Domain Service only, so dbSetName is empty
                object instance = serviceHelper.GetMethodOwner(string.Empty, methodData);
                object invokeRes = methodData.MethodInfo.Invoke(instance, [.. methParams]);
                object methodResult = await PropHelper.GetMethodResult(invokeRes);

                if (method.methodResult)
                {
                    ctx.Response.result = methodResult;
                }
            }

            await _next(ctx);
        }
    }
}
