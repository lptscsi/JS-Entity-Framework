namespace RIAPP.DataService.Core.UseCases.QueryMiddleware
{
    /// <summary>Configures middleware for read requests.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class QueryMiddlewareOptions<TService>
        where TService : BaseDomainService
    {
        /// <summary>Initializes the query middleware options.</summary>
        public QueryMiddlewareOptions()
        {

        }

    }
}
