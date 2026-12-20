namespace RIAPP.DataService.Core.UseCases.RefreshMiddleware
{
    /// <summary>Configures middleware for row refreshes.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class RefreshMiddlewareOptions<TService>
        where TService : BaseDomainService
    {
        /// <summary>Initializes the refresh middleware options.</summary>
        public RefreshMiddlewareOptions()
        {

        }

    }
}
