namespace RIAPP.DataService.Core.UseCases.InvokeMiddleware
{
    /// <summary>Configures middleware for direct method calls.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class InvokeMiddlewareOptions<TService>
        where TService : BaseDomainService
    {
        /// <summary>Initializes the invocation middleware options.</summary>
        public InvokeMiddlewareOptions()
        {

        }

    }
}
