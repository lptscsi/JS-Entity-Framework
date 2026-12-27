using Pipeline;
using RIAPP.DataService.Core.Metadata;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.UseCases.InvokeMiddleware
{
    /// <summary>Checks access to the requested service method.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class AuthorizeMiddleware<TService>
         where TService : BaseDomainService
    {
        private readonly RequestDelegate<InvokeContext<TService>> _next;

        // The pipeline builder passes options to all middleware constructors.
        /// <summary>Connects method authorization to invocation.</summary>
        /// <param name="next">Next stage in the request pipeline.</param>
        /// <param name="options">Options supplied when the middleware is constructed.</param>
        public AuthorizeMiddleware(RequestDelegate<InvokeContext<TService>> next, InvokeMiddlewareOptions<TService> options)
        {
            _next = next;
        }

        /// <summary>Authorizes the requested invocation before continuing.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <returns>A task that completes when this stage and any subsequent stages it calls have finished.</returns>
        public async Task Invoke(InvokeContext<TService> ctx)
        {
            Security.IAuthorizer<TService> authorizer = ctx.ServiceContainer.GetAuthorizer();
            RunTimeMetadata metadata = ctx.Service.GetMetadata();

            MethodDescription method = metadata.GetInvokeMethod(ctx.Request.methodName);
            await authorizer.CheckUserRightsToExecute(method.GetMethodData());

            await _next(ctx);
        }
    }
}
