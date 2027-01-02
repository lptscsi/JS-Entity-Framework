using Pipeline;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Core.UseCases.QueryMiddleware;
using RIAPP.DataService.Utils.Extensions;
using System;
using System.Reflection;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core
{
    /// <summary>Resolves set metadata and runs the query pipeline.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="service">Domain service handling the request.</param>
    /// <param name="onError">Callback that maps an exception to a client-facing message.</param>
    /// <param name="pipeline">Configured middleware chain for this operation.</param>
    public class QueryOperationsUseCase<TService>(BaseDomainService service, Func<Exception, string> onError, RequestDelegate<QueryContext<TService>> pipeline) : IQueryOperationsUseCase<TService>
         where TService : BaseDomainService
    {
        private readonly BaseDomainService _service = service;
        private readonly IServiceContainer<TService> _serviceContainer = (IServiceContainer<TService>)service.ServiceContainer;
        private readonly Func<Exception, string> _onError = onError ?? throw new ArgumentNullException(nameof(onError));
        private readonly RequestDelegate<QueryContext<TService>> _pipeline = pipeline;

        /// <inheritdoc/>
        public async Task<bool> Handle(QueryRequest message, IOutputPort<QueryResponse> outputPort)
        {
            QueryResponse response = new()
            {
                columns = [],
                pageIndex = message.pageIndex,
                pageCount = message.pageCount,
                dbSetName = message.dbSetName,
                rows = [],
                totalCount = null,
                error = null
            };

            try
            {
                _service.CheckVersion(message.metadataVersion);
                Metadata.RunTimeMetadata metadata = _service.GetMetadata();
                DbSetInfo dbSetInfo = metadata.DbSets.Get(message.dbSetName) ?? 
                    throw new InvalidOperationException($"The DbSet {message.dbSetName} was not found in metadata");

                message.SetDbSetInfo(dbSetInfo);

                bool isMultyPageRequest = dbSetInfo.enablePaging && message.pageCount > 1;

                QueryContext<TService> context = new(
                    message,
                    response,
                    (TService)_service,
                    _serviceContainer,
                    isMultyPageRequest);

                await _pipeline(context);
            }
            catch (Exception ex)
            {
                if (ex is TargetInvocationException)
                {
                    ex = ex.InnerException;
                }

                string err = _onError(ex);
                response.error = _service.DescribeError(ex, err);
            }

            outputPort.Handle(response);

            return true;
        }
    }
}
