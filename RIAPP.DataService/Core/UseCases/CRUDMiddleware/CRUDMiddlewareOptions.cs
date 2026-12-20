namespace RIAPP.DataService.Core.UseCases.CRUDMiddleware
{
    /// <summary>Configures middleware used when saving changes.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class CRUDMiddlewareOptions<TService>
        where TService : BaseDomainService
    {
        /// <summary>Initializes the change-set middleware options.</summary>
        public CRUDMiddlewareOptions()
        {

        }

    }
}
