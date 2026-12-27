using RIAPP.DataService.Core.Types;

namespace RIAPP.DataService.Core
{
    /// <summary>Handles client queries against exposed sets.</summary>
    public interface IQueryOperationsUseCase : IUseCaseRequestHandler<QueryRequest, QueryResponse>
    {
    }

    /// <summary>Binds query execution to a particular service type.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IQueryOperationsUseCase<TService> : IQueryOperationsUseCase
        where TService : BaseDomainService
    {
    }
}
