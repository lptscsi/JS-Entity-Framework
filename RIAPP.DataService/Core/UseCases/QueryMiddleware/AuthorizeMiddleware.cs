using Pipeline;
using RIAPP.DataService.Core.Metadata;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.UseCases.QueryMiddleware
{
    /// <summary>Checks access to a registered query.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class AuthorizeMiddleware<TService>
         where TService : BaseDomainService
    {
        private readonly RequestDelegate<QueryContext<TService>> _next;

        // The pipeline builder passes options to all middleware constructors.
        /// <summary>Connects query authorization to the next stage.</summary>
        /// <param name="next">Next stage in the request pipeline.</param>
        /// <param name="options">Options supplied when the middleware is constructed.</param>
        public AuthorizeMiddleware(RequestDelegate<QueryContext<TService>> next, QueryMiddlewareOptions<TService> options)
        {
            _next = next;
        }

        /// <summary>Checks read permissions before executing the query.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <returns>A task that completes when this stage and any subsequent stages it calls have finished.</returns>
        public async Task Invoke(QueryContext<TService> ctx)
        {
            Security.IAuthorizer<TService> authorizer = ctx.ServiceContainer.GetAuthorizer();
            RunTimeMetadata metadata = ctx.Service.GetMetadata();

            MethodDescription method = metadata.GetQueryMethod(ctx.Request.dbSetName, ctx.Request.queryName);
            await authorizer.CheckUserRightsToExecute(method.GetMethodData());

            await _next(ctx);
        }
    }
}
