using RIAPP.DataService.Core.Types;

namespace RIAPP.DataService.Core
{
    /// <summary>Handles requests to reload a single row.</summary>
    public interface IRefreshOperationsUseCase : IUseCaseRequestHandler<RefreshRequest, RefreshResponse>
    {
    }

    /// <summary>Binds row refresh to a particular service type.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IRefreshOperationsUseCase<TService> : IRefreshOperationsUseCase
        where TService : BaseDomainService
    {
    }
}
