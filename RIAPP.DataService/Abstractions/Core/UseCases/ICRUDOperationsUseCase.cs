using RIAPP.DataService.Core.Types;

namespace RIAPP.DataService.Core
{
    /// <summary>Handles a batch of related entity mutations.</summary>
    public interface ICRUDOperationsUseCase : IUseCaseRequestHandler<ChangeSetRequest, ChangeSetResponse>
    {
    }

    /// <summary>Binds change-set handling to a service type.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface ICRUDOperationsUseCase<TService> : ICRUDOperationsUseCase
        where TService : BaseDomainService
    {
    }

}
