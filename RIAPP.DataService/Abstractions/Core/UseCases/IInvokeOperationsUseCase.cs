using RIAPP.DataService.Core.Types;

namespace RIAPP.DataService.Core
{
    /// <summary>Handles calls to service methods exposed for invocation.</summary>
    public interface IInvokeOperationsUseCase : IUseCaseRequestHandler<InvokeRequest, InvokeResponse>
    {
    }

    /// <summary>Binds invocation handling to a particular service type.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IInvokeOperationsUseCase<TService> : IInvokeOperationsUseCase
        where TService : BaseDomainService
    {
    }
}
